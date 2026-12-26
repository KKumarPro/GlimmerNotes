import {
  type Activity, type ChatMessage, type ContactMessage, type Conversation, type Friend, type FriendWithDetails,
  type Game, type InsertActivity, type InsertGame, type InsertMemory, type InsertUser,
  type Memory, type Pet, type User, type UserSummary,
  activities, chatMessages, contactMessages, friends, games, handledRequests, memories, pets,
  sessions, users,
} from "@shared/schema";
import { nextStreak, visibleStreak } from "@shared/streaks";
import { and, count, desc, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db } from "./db";

/** Chats are ephemeral: messages disappear after 24 hours. */
const CHAT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const chatCutoff = () => new Date(Date.now() - CHAT_LIFETIME_MS);

const summaryColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
};

const friendshipBetween = (a: string, b: string) =>
  or(
    and(eq(friends.userId, a), eq(friends.friendId, b)),
    and(eq(friends.userId, b), eq(friends.friendId, a)),
  );

/** Joins a friendship row to whichever of its two users is not `userId`. */
const otherUserOf = (userId: string) =>
  or(
    and(eq(friends.userId, userId), eq(users.id, friends.friendId)),
    and(eq(friends.friendId, userId), eq(users.id, friends.userId)),
  );

class DatabaseStorage {
  // ---- Users ----

  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserSummary(id: string): Promise<UserSummary | undefined> {
    const [user] = await db.select(summaryColumns).from(users).where(eq(users.id, id));
    return user;
  }

  async getUserSummaries(ids: string[]): Promise<Map<string, UserSummary>> {
    if (ids.length === 0) return new Map();
    const rows = await db.select(summaryColumns).from(users).where(inArray(users.id, ids));
    return new Map(rows.map((user) => [user.id, user]));
  }

  async countUsers(): Promise<number> {
    const [row] = await db.select({ n: count() }).from(users);
    return row.n;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  /** Creates the user together with their first pet. */
  async createUser(values: InsertUser): Promise<User> {
    return db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values(values).returning();
      await tx.insert(pets).values({ userId: user.id });
      return user;
    });
  }

  async setPassword(id: string, password: string): Promise<void> {
    await db.update(users).set({ password }).where(eq(users.id, id));
  }

  async setDisplayName(id: string, displayName: string): Promise<User> {
    const [user] = await db.update(users).set({ displayName }).where(eq(users.id, id)).returning();
    return user;
  }

  /** Logs a user out everywhere except in the given session. */
  async deleteSessions(userId: string, exceptSessionId: string): Promise<void> {
    await db.delete(sessions).where(and(
      sql`${sessions.sess}->'passport'->>'user' = ${userId}`,
      ne(sessions.sid, exceptSessionId),
    ));
  }

  async deleteExpiredSessions(): Promise<void> {
    await db.delete(sessions).where(lt(sessions.expire, new Date()));
  }

  /** Everything stored about a user, for them to download. */
  async exportUser(userId: string) {
    const [friendRows, memoryRows, petRows, messageRows, gameRows, activityRows] = await Promise.all([
      this.getFriends(userId),
      db.select().from(memories).where(eq(memories.userId, userId)).orderBy(memories.createdAt),
      db.select().from(pets).where(or(eq(pets.userId, userId), eq(pets.coCarerId, userId))),
      db.select().from(chatMessages).where(and(
        or(eq(chatMessages.senderId, userId), eq(chatMessages.receiverId, userId)),
        gt(chatMessages.createdAt, chatCutoff()),
      )).orderBy(chatMessages.createdAt),
      // Without the state of the game, which holds the opponent's hidden cards.
      db.select({
        id: games.id, gameType: games.gameType, status: games.status, winnerId: games.winnerId,
        player1Id: games.player1Id, player2Id: games.player2Id, createdAt: games.createdAt,
      }).from(games).where(or(eq(games.player1Id, userId), eq(games.player2Id, userId))),
      db.select().from(activities).where(eq(activities.userId, userId)).orderBy(activities.createdAt),
    ]);
    return {
      friends: friendRows, memories: memoryRows, pets: petRows,
      messages: messageRows, games: gameRows, activities: activityRows,
    };
  }

  /** Deletes a user and everything of theirs. Returns the ids of the friends they had. */
  async deleteUser(userId: string): Promise<string[]> {
    return db.transaction(async (tx) => {
      // Blocks new rows that point to this user while the old ones are removed.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      const removed = await tx.delete(friends)
        .where(or(eq(friends.userId, userId), eq(friends.friendId, userId)))
        .returning();
      const otherId = (f: Friend) => (f.userId === userId ? f.friendId : f.userId);
      const friendIds = removed.filter((f) => f.status === "accepted").map(otherId);
      if (friendIds.length > 0) {
        await tx.update(users)
          .set({ friendsCount: sql`greatest(coalesce(${users.friendsCount}, 0) - 1, 0)` })
          .where(inArray(users.id, friendIds));
      }
      await tx.update(pets).set({ coCarerId: null }).where(eq(pets.coCarerId, userId));
      await tx.delete(pets).where(eq(pets.userId, userId));
      await tx.delete(memories).where(eq(memories.userId, userId));
      await tx.delete(activities).where(eq(activities.userId, userId));
      await tx.delete(chatMessages)
        .where(or(eq(chatMessages.senderId, userId), eq(chatMessages.receiverId, userId)));
      await tx.delete(games).where(or(eq(games.player1Id, userId), eq(games.player2Id, userId)));
      await tx.delete(handledRequests).where(eq(handledRequests.userId, userId));
      await tx.delete(sessions).where(sql`${sessions.sess}->'passport'->>'user' = ${userId}`);
      await tx.delete(users).where(eq(users.id, userId));
      return removed.map(otherId);
    });
  }

  /** Logs something the user did and keeps their daily streak going. */
  async recordActivity(activity: InsertActivity): Promise<void> {
    await this.logActivity(activity);
    await this.touchUserStreak(activity.userId);
  }

  /** Adds to the activity feed only, for things that happened to the user. */
  async logActivity(activity: InsertActivity): Promise<void> {
    await db.insert(activities).values(activity);
  }

  async touchUserStreak(userId: string): Promise<void> {
    const user = await this.getUser(userId);
    if (!user) return;
    const now = new Date();
    const currentStreak = nextStreak(user.currentStreak ?? 0, user.lastActive, now);
    await db.update(users).set({
      currentStreak,
      longestStreak: Math.max(user.longestStreak ?? 0, currentStreak),
      lastActive: now,
    }).where(eq(users.id, userId));
  }

  async getActivities(userId: string, limit: number): Promise<Activity[]> {
    return db.select().from(activities)
      .where(eq(activities.userId, userId))
      .orderBy(desc(activities.createdAt))
      .limit(limit);
  }

  // ---- Memories ----

  async createMemory(values: InsertMemory): Promise<Memory> {
    return db.transaction(async (tx) => {
      const [memory] = await tx.insert(memories).values(values).returning();
      await tx.update(users)
        .set({ memoriesCount: sql`coalesce(${users.memoriesCount}, 0) + 1` })
        .where(eq(users.id, values.userId));
      return memory;
    });
  }

  async getMemories(userId: string, limit: number, offset = 0): Promise<Memory[]> {
    return db.select().from(memories)
      .where(eq(memories.userId, userId))
      .orderBy(desc(memories.createdAt), desc(memories.id))
      .limit(limit)
      .offset(offset);
  }

  async countMemories(userId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(memories).where(eq(memories.userId, userId));
    return row.n;
  }

  /** Returns false when the memory does not exist or belongs to someone else. */
  async deleteMemory(id: string, userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const deleted = await tx.delete(memories)
        .where(and(eq(memories.id, id), eq(memories.userId, userId)))
        .returning({ id: memories.id });
      if (deleted.length === 0) return false;
      await tx.update(users)
        .set({ memoriesCount: sql`greatest(coalesce(${users.memoriesCount}, 0) - 1, 0)` })
        .where(eq(users.id, userId));
      return true;
    });
  }

  // ---- Friends ----

  async getFriends(userId: string): Promise<Omit<FriendWithDetails, "online">[]> {
    const rows = await db.select({ friendship: friends, friend: summaryColumns })
      .from(friends)
      .innerJoin(users, otherUserOf(userId))
      .orderBy(users.username);
    const now = new Date();
    return rows.map(({ friendship, friend }) => ({
      ...friendship,
      streakCount: visibleStreak(friendship.streakCount ?? 0, friendship.lastInteraction, now),
      friend,
    }));
  }

  async getFriendship(a: string, b: string): Promise<Friend | undefined> {
    const [friendship] = await db.select().from(friends).where(friendshipBetween(a, b));
    return friendship;
  }

  async areFriends(a: string, b: string): Promise<boolean> {
    return (await this.getFriendship(a, b))?.status === "accepted";
  }

  async countFriends(userId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(friends).where(and(
      or(eq(friends.userId, userId), eq(friends.friendId, userId)),
      eq(friends.status, "accepted"),
    ));
    return row.n;
  }

  /** Returns undefined when the two already have a friendship or a request. */
  async createFriendRequest(userId: string, friendId: string): Promise<Friend | undefined> {
    return db.transaction(async (tx) => {
      // Two people adding each other at the same moment take turns.
      await tx.select({ id: users.id }).from(users)
        .where(inArray(users.id, [userId, friendId])).orderBy(users.id).for("update");
      const [existing] = await tx.select().from(friends).where(friendshipBetween(userId, friendId));
      if (existing) return undefined;
      const [friend] = await tx.insert(friends).values({ userId, friendId }).returning();
      return friend;
    });
  }

  /** Accepts a pending request, but only for the person it was sent to. */
  async acceptFriendRequest(id: string, recipientId: string): Promise<Friend | undefined> {
    return db.transaction(async (tx) => {
      const [friend] = await tx.update(friends)
        .set({ status: "accepted" })
        .where(and(
          eq(friends.id, id),
          eq(friends.friendId, recipientId),
          eq(friends.status, "pending"),
        ))
        .returning();
      if (!friend) return undefined;
      await tx.update(users)
        .set({ friendsCount: sql`coalesce(${users.friendsCount}, 0) + 1` })
        .where(or(eq(users.id, friend.userId), eq(users.id, friend.friendId)));
      return friend;
    });
  }

  /** Declines a request, cancels one, or ends a friendship with any shared pet care. */
  async removeFriendship(id: string, userId: string): Promise<Friend | undefined> {
    return db.transaction(async (tx) => {
      const [friend] = await tx.delete(friends)
        .where(and(
          eq(friends.id, id),
          or(eq(friends.userId, userId), eq(friends.friendId, userId)),
        ))
        .returning();
      if (!friend) return undefined;
      if (friend.status === "accepted") {
        await tx.update(users)
          .set({ friendsCount: sql`greatest(coalesce(${users.friendsCount}, 0) - 1, 0)` })
          .where(or(eq(users.id, friend.userId), eq(users.id, friend.friendId)));
        await tx.update(pets).set({ coCarerId: null }).where(or(
          and(eq(pets.userId, friend.userId), eq(pets.coCarerId, friend.friendId)),
          and(eq(pets.userId, friend.friendId), eq(pets.coCarerId, friend.userId)),
        ));
      }
      return friend;
    });
  }

  async touchFriendStreak(a: string, b: string): Promise<void> {
    const friendship = await this.getFriendship(a, b);
    if (!friendship) return;
    const now = new Date();
    await db.update(friends).set({
      streakCount: nextStreak(friendship.streakCount ?? 0, friendship.lastInteraction, now),
      lastInteraction: now,
    }).where(eq(friends.id, friendship.id));
  }

  // ---- Pets ----

  /**
   * The pet a user cares for: the one shared with them if there is one,
   * otherwise their own.
   */
  async getPet(userId: string): Promise<Pet | undefined> {
    const [pet] = await db.select().from(pets)
      .where(or(eq(pets.userId, userId), eq(pets.coCarerId, userId)))
      .orderBy(sql`case when ${pets.coCarerId} = ${userId} then 0 else 1 end`)
      .limit(1);
    return pet;
  }

  /** Locks the pet while `change` runs, so two carers cannot overwrite each other. */
  async updatePet(id: string, change: (pet: Pet) => Partial<Pet>): Promise<Pet | undefined> {
    return db.transaction(async (tx) => {
      const [pet] = await tx.select().from(pets).where(eq(pets.id, id)).for("update");
      if (!pet) return undefined;
      const [updated] = await tx.update(pets).set(change(pet)).where(eq(pets.id, id)).returning();
      return updated;
    });
  }

  // ---- Chat ----

  async createChatMessage(senderId: string, receiverId: string, content: string): Promise<ChatMessage> {
    const [message] = await db.insert(chatMessages)
      .values({ senderId, receiverId, content })
      .returning();
    return message;
  }

  async deleteExpiredChatMessages(): Promise<number> {
    const deleted = await db.delete(chatMessages)
      .where(lt(chatMessages.createdAt, chatCutoff()))
      .returning({ id: chatMessages.id });
    return deleted.length;
  }

  /** The latest messages between two people, oldest first. */
  async getChatMessages(a: string, b: string, limit = 200): Promise<ChatMessage[]> {
    const latest = await db.select().from(chatMessages)
      .where(and(
        or(
          and(eq(chatMessages.senderId, a), eq(chatMessages.receiverId, b)),
          and(eq(chatMessages.senderId, b), eq(chatMessages.receiverId, a)),
        ),
        gt(chatMessages.createdAt, chatCutoff()),
      ))
      .orderBy(desc(chatMessages.createdAt))
      .limit(limit);
    return latest.reverse();
  }

  /** Accepted friends with the last message of each chat, most recent chat first. */
  async getConversations(userId: string): Promise<Omit<Conversation, "online">[]> {
    const partnerId = sql<string>`case when ${chatMessages.senderId} = ${userId}
      then ${chatMessages.receiverId} else ${chatMessages.senderId} end`.as("partner_id");
    const recent = db.select({ message: chatMessages, partnerId })
      .from(chatMessages)
      .where(and(
        or(eq(chatMessages.senderId, userId), eq(chatMessages.receiverId, userId)),
        gt(chatMessages.createdAt, chatCutoff()),
      ))
      .orderBy(desc(chatMessages.createdAt));

    const [friendRows, messageRows] = await Promise.all([this.getFriends(userId), recent]);
    const lastByPartner = new Map<string, ChatMessage>();
    for (const { message, partnerId } of messageRows) {
      if (!lastByPartner.has(partnerId)) lastByPartner.set(partnerId, message);
    }
    const time = (c: { lastMessage: ChatMessage | null }) => c.lastMessage?.createdAt?.getTime() ?? 0;
    return friendRows
      .filter((f) => f.status === "accepted")
      .map((f) => ({
        friendshipId: f.id,
        friend: f.friend,
        lastMessage: lastByPartner.get(f.friend.id) ?? null,
      }))
      .sort((a, b) => time(b) - time(a));
  }

  // ---- Games ----

  async createGame(values: InsertGame): Promise<Game> {
    const [game] = await db.insert(games).values(values).returning();
    return game;
  }

  async getGame(id: string): Promise<Game | undefined> {
    const [game] = await db.select().from(games).where(eq(games.id, id));
    return game;
  }

  async getActiveGames(userId: string): Promise<Game[]> {
    return db.select().from(games)
      .where(and(
        or(eq(games.player1Id, userId), eq(games.player2Id, userId)),
        eq(games.status, "active"),
      ))
      .orderBy(desc(games.createdAt));
  }

  /** Locks the game while `change` runs, so simultaneous moves are applied in turn. */
  async updateGame(id: string, change: (game: Game) => Partial<Game>): Promise<Game | undefined> {
    return db.transaction(async (tx) => {
      const [game] = await tx.select().from(games).where(eq(games.id, id)).for("update");
      if (!game) return undefined;
      const [updated] = await tx.update(games).set(change(game)).where(eq(games.id, id)).returning();
      return updated;
    });
  }

  // ---- Contact form ----

  async createContactMessage(values: typeof contactMessages.$inferInsert): Promise<void> {
    await db.insert(contactMessages).values(values);
  }

  async getContactMessages(limit: number): Promise<ContactMessage[]> {
    return db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt)).limit(limit);
  }

  async deleteContactMessage(id: string): Promise<boolean> {
    const deleted = await db.delete(contactMessages)
      .where(eq(contactMessages.id, id)).returning({ id: contactMessages.id });
    return deleted.length > 0;
  }

  // ---- Repeated requests ----

  /** Returns false when this request was already received. */
  async claimRequest(userId: string, key: string): Promise<boolean> {
    const claimed = await db.insert(handledRequests).values({ userId, key })
      .onConflictDoNothing().returning({ key: handledRequests.key });
    return claimed.length > 0;
  }

  async getRequest(userId: string, key: string) {
    const [request] = await db.select().from(handledRequests)
      .where(and(eq(handledRequests.userId, userId), eq(handledRequests.key, key)));
    return request;
  }

  async finishRequest(userId: string, key: string, status: number, response: unknown): Promise<void> {
    await db.update(handledRequests).set({ status, response })
      .where(and(eq(handledRequests.userId, userId), eq(handledRequests.key, key)));
  }

  async releaseRequest(userId: string, key: string): Promise<void> {
    await db.delete(handledRequests)
      .where(and(eq(handledRequests.userId, userId), eq(handledRequests.key, key)));
  }

  /** The browser only repeats a request within a minute or so. */
  async deleteOldRequests(): Promise<void> {
    await db.delete(handledRequests)
      .where(lt(handledRequests.createdAt, new Date(Date.now() - 60 * 60 * 1000)));
  }
}

export const storage = new DatabaseStorage();
