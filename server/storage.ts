import { FRIENDSHIP_POINTS, pointsLeftToday } from "@shared/friendship";
import {
  type Activity, type ChatMessage, type ContactMessage, type Conversation, type Friend, type FriendWithDetails, type Invite,
  type Game, type InsertActivity, type InsertGame, type InsertMemory, type InsertUser,
  type DailyStats, type EmailCode, type Memory, type MemoryWithAuthor, type NewNotification, type NotificationWithActor, type Pet, type PushSubscriptionRow, type User, type UserSummary,
  activities, avatars, chatMessages, contactMessages, dailyStats, emailCodes, friends, games, handledRequests, invites, memories, notifications, pets,
  pushSubscriptions, sessions, settings, users,
} from "@shared/schema";
import { dayOf, daysBetween, nextStreak, visibleStreak } from "@shared/streaks";
import { and, count, desc, eq, exists, gt, gte, inArray, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { db } from "./db";
import { newEgg } from "./pets";

/** Chats are ephemeral: messages disappear after 24 hours. */
const CHAT_LIFETIME_MS = 24 * 60 * 60 * 1000;
const chatCutoff = () => new Date(Date.now() - CHAT_LIFETIME_MS);
const DAY_MS = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

const summaryColumns = {
  id: users.id,
  username: users.username,
  displayName: users.displayName,
  avatar: users.avatar,
};

/** The two friends of a friendship may live in different time zones. Its days follow the first one's. */
const friendshipTimezone = sql<string>`(select u.timezone from users u where u.id = ${friends.userId})`;

/** Memories that `userId` may see: their own, and what friends share with them. */
const memoriesFor = (userId: string) =>
  or(
    eq(memories.userId, userId),
    and(
      or(eq(memories.isPublic, true), eq(memories.sharedWithId, userId)),
      exists(db.select({ one: sql`1` }).from(friends).where(and(
        eq(friends.status, "accepted"),
        or(
          and(eq(friends.userId, memories.userId), eq(friends.friendId, userId)),
          and(eq(friends.friendId, memories.userId), eq(friends.userId, userId)),
        ),
      ))),
    ),
  );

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
    const [user] = await db.select().from(users)
      .where(eq(sql`lower(${users.email})`, email.toLowerCase()))
      .orderBy(users.createdAt).limit(1);
    return user;
  }

  /** Creates the user together with the egg of their first pet. */
  async createUser(values: InsertUser, emailVerifiedAt: Date | null = null): Promise<User> {
    return db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ ...values, emailVerifiedAt }).returning();
      await tx.insert(pets).values({ userId: user.id, ...newEgg() });
      return user;
    });
  }

  /** Codes that were sent before for this account stop working. */
  async setPassword(id: string, password: string): Promise<void> {
    await db.update(users).set({ password }).where(eq(users.id, id));
    await db.delete(emailCodes).where(sql`${emailCodes.data}->>'userId' = ${id}`);
  }

  /** The user has shown that this address is theirs. */
  async setVerifiedEmail(id: string, email: string): Promise<User> {
    const [user] = await db.update(users).set({ email, emailVerifiedAt: new Date() }).where(eq(users.id, id)).returning();
    return user;
  }

  // ---- Codes sent by email ----

  /** A second code with the same id replaces the first. */
  async saveEmailCode(values: Pick<EmailCode, "id" | "purpose" | "email" | "codeHash" | "data" | "expiresAt">): Promise<void> {
    const fresh = { ...values, tries: 0, createdAt: new Date() };
    await db.insert(emailCodes).values(fresh).onConflictDoUpdate({ target: emailCodes.id, set: fresh });
  }

  async getEmailCode(id: string): Promise<EmailCode | undefined> {
    const [entry] = await db.select().from(emailCodes).where(eq(emailCodes.id, id));
    return entry;
  }

  /** Uses up one try. Returns nothing when none are left, or the code is too old. */
  async countCodeTry(id: string, purpose: EmailCode["purpose"], most: number): Promise<EmailCode | undefined> {
    const [entry] = await db.update(emailCodes).set({ tries: sql`${emailCodes.tries} + 1` }).where(and(
      eq(emailCodes.id, id), eq(emailCodes.purpose, purpose), lt(emailCodes.tries, most), gt(emailCodes.expiresAt, new Date()),
    )).returning();
    return entry;
  }

  async deleteEmailCode(id: string): Promise<boolean> {
    return (await db.delete(emailCodes).where(eq(emailCodes.id, id)).returning({ id: emailCodes.id })).length > 0;
  }

  async deleteOldEmailCodes(): Promise<void> {
    await db.delete(emailCodes).where(lt(emailCodes.expiresAt, new Date()));
  }

  async setDisplayName(id: string, displayName: string): Promise<User> {
    const [user] = await db.update(users).set({ displayName }).where(eq(users.id, id)).returning();
    return user;
  }

  /** `photo` is only given for an uploaded picture. */
  async setAvatar(userId: string, avatar: string | null, photo?: { type: string; data: string }): Promise<User> {
    return db.transaction(async (tx) => {
      const [user] = await tx.update(users).set({ avatar }).where(eq(users.id, userId)).returning();
      if (photo) {
        await tx.insert(avatars).values({ userId, ...photo })
          .onConflictDoUpdate({ target: avatars.userId, set: photo });
      } else {
        await tx.delete(avatars).where(eq(avatars.userId, userId));
      }
      return user;
    });
  }

  async getAvatarPhoto(userId: string) {
    const [photo] = await db.select().from(avatars).where(eq(avatars.userId, userId));
    return photo;
  }

  /** Logs a user out everywhere except in the given session. */
  async deleteSessions(userId: string, exceptSessionId = ""): Promise<void> {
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
    const [friendRows, memoryRows, petRows, messageRows, gameRows, activityRows, dayRows, photo] = await Promise.all([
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
      this.getDailyStats(userId, "2000-01-01"),
      this.getAvatarPhoto(userId),
    ]);
    return {
      friends: friendRows, memories: memoryRows, pets: petRows,
      messages: messageRows, games: gameRows, activities: activityRows,
      days: dayRows, profilePicture: photo ? `data:${photo.type};base64,${photo.data}` : null,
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
      await tx.update(pets).set({ coCarerId: null, partnerCaredAt: null }).where(eq(pets.coCarerId, userId));
      await tx.delete(pets).where(eq(pets.userId, userId));
      await tx.delete(memories).where(eq(memories.userId, userId));
      await tx.update(memories).set({ sharedWithId: null }).where(eq(memories.sharedWithId, userId));
      await tx.delete(avatars).where(eq(avatars.userId, userId));
      await tx.delete(dailyStats).where(eq(dailyStats.userId, userId));
      await tx.delete(activities).where(eq(activities.userId, userId));
      await tx.delete(chatMessages)
        .where(or(eq(chatMessages.senderId, userId), eq(chatMessages.receiverId, userId)));
      await tx.delete(games).where(or(eq(games.player1Id, userId), eq(games.player2Id, userId)));
      await tx.delete(handledRequests).where(eq(handledRequests.userId, userId));
      await tx.delete(sessions).where(sql`${sessions.sess}->'passport'->>'user' = ${userId}`);
      await tx.delete(notifications).where(or(eq(notifications.userId, userId), eq(notifications.actorId, userId)));
      await tx.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
      await tx.delete(emailCodes).where(sql`${emailCodes.data}->>'userId' = ${userId}`);
      await tx.delete(invites).where(eq(invites.userId, userId));
      await tx.delete(users).where(eq(users.id, userId));
      return removed.map(otherId);
    });
  }

  /** Adds to the activity feed. */
  async logActivity(activity: InsertActivity): Promise<void> {
    await db.insert(activities).values(activity);
  }

  /** Being online is enough to keep the daily streak going. */
  async markOnline(userId: string, timezone: string, now = new Date()): Promise<User | undefined> {
    return db.transaction(async (tx) => {
      // A page sends several requests at once. They take turns, so a day counts once.
      const [user] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
      if (!user) return undefined;
      const currentStreak = nextStreak(user.currentStreak ?? 0, user.lastActive, now, timezone);
      const [updated] = await tx.update(users).set({
        currentStreak,
        longestStreak: Math.max(user.longestStreak ?? 0, currentStreak),
        lastActive: now,
        timezone,
      }).where(eq(users.id, userId)).returning();
      await tx.insert(dailyStats).values({ userId, day: dayOf(now, timezone) }).onConflictDoNothing();
      return updated;
    });
  }

  /** Counts something the user did today. */
  async countToday(user: { id: string; timezone: string }, what: "messages" | "memories" | "care" | "games"): Promise<void> {
    await db.insert(dailyStats).values({ userId: user.id, day: dayOf(new Date(), user.timezone), [what]: 1 })
      .onConflictDoUpdate({
        target: [dailyStats.userId, dailyStats.day],
        set: { [what]: sql`${dailyStats[what]} + 1` },
      });
  }

  async getDailyStats(userId: string, since: string): Promise<DailyStats[]> {
    const rows = await db.select().from(dailyStats)
      .where(and(eq(dailyStats.userId, userId), gte(dailyStats.day, since)))
      .orderBy(dailyStats.day);
    return rows.map(({ userId: _, ...stats }) => stats);
  }

  /** Old entries would fill the database without anyone ever seeing them. */
  async deleteOldHistory(): Promise<void> {
    await Promise.all([
      db.delete(activities).where(lt(activities.createdAt, daysAgo(90))),
      db.delete(dailyStats).where(lt(dailyStats.day, daysAgo(120).toISOString().slice(0, 10))),
      db.delete(games).where(or(
        and(ne(games.status, "active"), lt(games.createdAt, daysAgo(7))),
        lt(games.createdAt, daysAgo(60)),
      )),
    ]);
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

  /** Their own memories, and those that friends shared with them. */
  async getMemories(userId: string, limit: number, offset = 0): Promise<MemoryWithAuthor[]> {
    const rows = await db.select({ memory: memories, author: summaryColumns }).from(memories)
      .innerJoin(users, eq(users.id, memories.userId))
      .where(memoriesFor(userId))
      .orderBy(desc(memories.createdAt), desc(memories.id))
      .limit(limit)
      .offset(offset);
    return rows.map(({ memory, author }) => ({ ...memory, author }));
  }

  /** Only what they wrote themselves, for the assistant. */
  async getOwnMemories(userId: string, limit: number): Promise<Memory[]> {
    return db.select().from(memories).where(eq(memories.userId, userId))
      .orderBy(desc(memories.createdAt)).limit(limit);
  }

  async getMemory(id: string, userId: string): Promise<MemoryWithAuthor | undefined> {
    const [row] = await db.select({ memory: memories, author: summaryColumns }).from(memories)
      .innerJoin(users, eq(users.id, memories.userId))
      .where(and(eq(memories.id, id), memoriesFor(userId)));
    return row && { ...row.memory, author: row.author };
  }

  /** One older memory to look back on: the same one all day, another one tomorrow. */
  async getMemoryToRemember(userId: string, day: string): Promise<MemoryWithAuthor | undefined> {
    const [row] = await db.select({ id: memories.id }).from(memories)
      .where(and(memoriesFor(userId), lt(memories.createdAt, daysAgo(1))))
      .orderBy(sql`md5(${memories.id} || ${day})`)
      .limit(1);
    return row && this.getMemory(row.id, userId);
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
    const rows = await db.select({ friendship: friends, friend: summaryColumns, timezone: friendshipTimezone })
      .from(friends)
      .innerJoin(users, otherUserOf(userId))
      .orderBy(users.username);
    const now = new Date();
    return rows.map(({ friendship, friend, timezone }) => ({
      ...friendship,
      streakCount: visibleStreak(friendship.streakCount ?? 0, friendship.lastInteraction, now, timezone),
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

  /** Keeps the newest links of a person, so that forgotten ones don't pile up. */
  async createInvite(invite: Pick<Invite, "code" | "userId" | "expiresAt">, keep: number): Promise<void> {
    await db.insert(invites).values(invite);
    const old = await db.select({ code: invites.code }).from(invites)
      .where(eq(invites.userId, invite.userId)).orderBy(desc(invites.createdAt)).offset(keep);
    if (old.length > 0) await db.delete(invites).where(inArray(invites.code, old.map(({ code }) => code)));
  }

  async getInvite(code: string) {
    const [invite] = await db.select({ code: invites.code, from: summaryColumns }).from(invites)
      .innerJoin(users, eq(invites.userId, users.id))
      .where(and(eq(invites.code, code), gt(invites.expiresAt, new Date())));
    return invite;
  }

  /**
   * Uses up the link and makes the two friends at once: one of them sent it,
   * the other one accepted. Returns undefined, and keeps the link, when that isn't possible.
   */
  async acceptInvite(code: string, userId: string): Promise<Friend | undefined> {
    return db.transaction(async (tx) => {
      // Of two people who open the link at the same moment, the second finds it used.
      const [invite] = await tx.select().from(invites)
        .where(and(eq(invites.code, code), gt(invites.expiresAt, new Date()))).for("update");
      if (!invite || invite.userId === userId) return undefined;
      const both = [invite.userId, userId];
      await tx.select({ id: users.id }).from(users).where(inArray(users.id, both)).orderBy(users.id).for("update");
      const [existing] = await tx.select().from(friends).where(friendshipBetween(invite.userId, userId));
      if (existing && existing.status !== "pending") return undefined;
      const [friend] = existing
        ? await tx.update(friends).set({ status: "accepted" }).where(eq(friends.id, existing.id)).returning()
        : await tx.insert(friends).values({ userId: invite.userId, friendId: userId, status: "accepted" }).returning();
      await tx.update(users)
        .set({ friendsCount: sql`coalesce(${users.friendsCount}, 0) + 1` }).where(inArray(users.id, both));
      await tx.delete(invites).where(eq(invites.code, code));
      return friend;
    });
  }

  async deleteOldInvites(): Promise<void> {
    await db.delete(invites).where(lt(invites.expiresAt, new Date()));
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
        await tx.update(pets).set({ coCarerId: null, partnerCaredAt: null }).where(or(
          and(eq(pets.userId, friend.userId), eq(pets.coCarerId, friend.friendId)),
          and(eq(pets.userId, friend.friendId), eq(pets.coCarerId, friend.userId)),
        ));
      }
      return friend;
    });
  }

  /** Two friends did something together: their streak goes on and their score grows. */
  async strengthenFriendship(a: string, b: string, points: number, now = new Date()): Promise<void> {
    await db.transaction(async (tx) => {
      const [row] = await tx.select({ friendship: friends, timezone: friendshipTimezone }).from(friends)
        .where(friendshipBetween(a, b)).for("update");
      if (row?.friendship.status !== "accepted") return;
      const { friendship, timezone } = row;
      const { lastInteraction } = friendship;
      const before = friendship.streakCount ?? 0;
      const streakCount = nextStreak(before, lastInteraction, now, timezone);
      const sameDay = lastInteraction !== null && daysBetween(lastInteraction, now, timezone) <= 0;
      const earnedToday = sameDay ? friendship.pointsToday : 0;
      const earned = pointsLeftToday(earnedToday, points + (streakCount > before ? FRIENDSHIP_POINTS.streak : 0));
      await tx.update(friends).set({
        streakCount,
        lastInteraction: now,
        points: friendship.points + earned,
        pointsToday: earnedToday + earned,
      }).where(eq(friends.id, friendship.id));
    });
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

  /** Which of these people already look after a pet with someone. */
  async getCoCarers(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const rows = await db.select({ userId: pets.userId, coCarerId: pets.coCarerId }).from(pets).where(and(
      sql`${pets.coCarerId} is not null`,
      or(inArray(pets.userId, userIds), inArray(pets.coCarerId, userIds)),
    ));
    return new Set(rows.flatMap((row) => [row.userId, row.coCarerId!]));
  }

  /** Makes two people look after the first one's pet. Returns why not, if it isn't possible. */
  async sharePet(ownerId: string, partnerId: string): Promise<string | null> {
    return db.transaction(async (tx) => {
      // Two people choosing each other at the same moment take turns.
      await tx.select({ id: users.id }).from(users)
        .where(inArray(users.id, [ownerId, partnerId])).orderBy(users.id).for("update");
      const shared = await tx.select().from(pets).where(and(
        sql`${pets.coCarerId} is not null`,
        or(inArray(pets.userId, [ownerId, partnerId]), inArray(pets.coCarerId, [ownerId, partnerId])),
      ));
      if (shared.some((pet) => pet.userId === ownerId || pet.coCarerId === ownerId)) return "You already share a pet with someone";
      if (shared.length > 0) return "They already share a pet with someone";
      await tx.update(pets).set({ coCarerId: partnerId, partnerCaredAt: null }).where(eq(pets.userId, ownerId));
      return null;
    });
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

  /** Returns false when there was nothing new to see. */
  async markChatRead(readerId: string, senderId: string): Promise<boolean> {
    const read = await db.update(chatMessages).set({ readAt: new Date() }).where(and(
      eq(chatMessages.senderId, senderId), eq(chatMessages.receiverId, readerId), isNull(chatMessages.readAt),
    )).returning({ id: chatMessages.id });
    return read.length > 0;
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

  // ---- Notifications ----

  /** Adds a notification, or counts it on top of an unread one with the same key. */
  async addNotification(userId: string, actorId: string | null, values: NewNotification): Promise<NotificationWithActor> {
    const [row] = await db.insert(notifications).values({ ...values, userId, actorId }).onConflictDoUpdate({
      target: [notifications.userId, notifications.key],
      set: {
        ...values, actorId, createdAt: new Date(), readAt: null,
        count: sql`case when ${notifications.readAt} is null then ${notifications.count} + 1 else 1 end`,
      },
    }).returning();
    return { ...row, actor: actorId ? (await this.getUserSummary(actorId)) ?? null : null };
  }

  /** The latest first. A chat message is gone after 24 hours, and so is the news about it. */
  async getNotifications(userId: string, limit = 30): Promise<NotificationWithActor[]> {
    const rows = await db.select({ notification: notifications, actor: summaryColumns }).from(notifications)
      .leftJoin(users, eq(users.id, notifications.actorId))
      .where(and(
        eq(notifications.userId, userId),
        or(ne(notifications.type, "chat"), gt(notifications.createdAt, chatCutoff())),
      ))
      .orderBy(desc(notifications.createdAt)).limit(limit);
    return rows.map(({ notification, actor }) => ({ ...notification, actor }));
  }

  /** For news that is over, such as a friend request that was answered. */
  async deleteNotification(userId: string, key: string): Promise<boolean> {
    return (await db.delete(notifications).where(and(eq(notifications.userId, userId), eq(notifications.key, key)))
      .returning({ id: notifications.id })).length > 0;
  }

  /** Without a link, all of them. Returns how many were still unread. */
  async markNotificationsRead(userId: string, link?: string): Promise<number> {
    const read = await db.update(notifications).set({ readAt: new Date() }).where(and(
      eq(notifications.userId, userId), isNull(notifications.readAt),
      link === undefined ? undefined : or(eq(notifications.link, link), sql`starts_with(${notifications.link}, ${`${link}?`})`),
    )).returning({ id: notifications.id });
    return read.length;
  }

  async deleteOldNotifications(): Promise<void> {
    await db.delete(notifications).where(or(
      and(eq(notifications.type, "chat"), lt(notifications.createdAt, chatCutoff())),
      lt(notifications.createdAt, daysAgo(30)),
    ));
    // Browsers whose login has ended.
    await db.delete(pushSubscriptions).where(notExists(
      db.select({ one: sql`1` }).from(sessions).where(eq(sessions.sid, pushSubscriptions.sessionId))));
  }

  async savePushSubscription(values: Omit<PushSubscriptionRow, "createdAt">): Promise<void> {
    await db.insert(pushSubscriptions).values(values)
      .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
  }

  async deletePushSubscription(endpoint: string, userId?: string): Promise<void> {
    await db.delete(pushSubscriptions).where(and(
      eq(pushSubscriptions.endpoint, endpoint), userId === undefined ? undefined : eq(pushSubscriptions.userId, userId)));
  }

  /** Only browsers in which the user is still logged in. */
  async getPushSubscriptions(userId: string): Promise<PushSubscriptionRow[]> {
    const rows = await db.select({ subscription: pushSubscriptions }).from(pushSubscriptions)
      .innerJoin(sessions, eq(sessions.sid, pushSubscriptions.sessionId))
      .where(and(eq(pushSubscriptions.userId, userId), gt(sessions.expire, new Date())));
    return rows.map(({ subscription }) => subscription);
  }

  /** Returns the saved value, or saves the given one if there is none yet. */
  async getOrCreateSetting<T>(key: string, create: () => T): Promise<T> {
    const find = async () => (await db.select().from(settings).where(eq(settings.key, key)))[0];
    let row = await find();
    if (!row) {
      await db.insert(settings).values({ key, value: create() }).onConflictDoNothing();
      row = await find();
    }
    return row.value as T;
  }

  /** Eggs that can hatch now, whose carers haven't been told yet. */
  async getReadyEggs(): Promise<Pet[]> {
    return db.select().from(pets).where(and(
      lte(pets.hatchesAt, new Date()),
      notExists(db.select({ one: sql`1` }).from(notifications).where(eq(notifications.key, sql`'egg:' || ${pets.id}`))),
    ));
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
