import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, date, json, index, primaryKey, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  /** When they proved that the email address is theirs. */
  emailVerifiedAt: timestamp("email_verified_at"),
  displayName: text("display_name"),
  role: text("role").$type<"user" | "admin">().notNull().default("user"),
  currentStreak: integer("current_streak").default(0),
  longestStreak: integer("longest_streak").default(0),
  memoriesCount: integer("memories_count").default(0),
  friendsCount: integer("friends_count").default(0),
  petLevel: integer("pet_level").default(1),
  /** "preset:3", "photo:<version>" with the photo in `avatars`, or empty for the first letter. */
  avatar: text("avatar"),
  /** Where their day begins and ends. The browser reports it. */
  timezone: text("timezone").notNull().default("UTC"),
  lastActive: timestamp("last_active").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const avatars = pgTable("avatars", {
  userId: varchar("user_id").primaryKey().references(() => users.id),
  type: text("type").notNull(),
  /** The picture in base64. Browsers shrink it to a few kilobytes first. */
  data: text("data").notNull(),
});

// What someone did on each day, for the graph on the dashboard. A day without
// a row is a day they missed.
export const dailyStats = pgTable("daily_stats", {
  userId: varchar("user_id").notNull().references(() => users.id),
  day: date("day", { mode: "string" }).notNull(),
  messages: integer("messages").notNull().default(0),
  memories: integer("memories").notNull().default(0),
  care: integer("care").notNull().default(0),
  games: integer("games").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);

export const memories = pgTable("memories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  content: text("content"),
  type: text("type").notNull(), // text, image, video
  starPosition: json("star_position").$type<{x: number, y: number, z: number}>(),
  /** Shared with every friend. */
  isPublic: boolean("is_public").default(false),
  /** Or shared with this friend only. */
  sharedWithId: varchar("shared_with_id").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("memories_user_created_idx").on(t.userId, t.createdAt),
  index("memories_shared_with_idx").on(t.sharedWithId),
]);

export const friends = pgTable("friends", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  friendId: varchar("friend_id").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"), // pending, accepted, blocked
  streakCount: integer("streak_count").default(0),
  points: integer("points").notNull().default(0),
  /** Only a limited number of points counts per day. */
  pointsToday: integer("points_today").notNull().default(0),
  lastInteraction: timestamp("last_interaction").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("friends_user_idx").on(t.userId),
  index("friends_friend_idx").on(t.friendId),
]);

export const pets = pgTable("pets", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  name: text("name").notNull().default("Stardust"),
  species: text("species").notNull().default("Nuvari"),
  level: integer("level").default(1),
  happiness: integer("happiness").default(50),
  energy: integer("energy").default(50),
  bond: integer("bond").default(30),
  mood: text("mood").default("Neutral"),
  health: integer("health").notNull().default(100),
  /** An egg can hatch from this moment. Empty once the pet is out. */
  hatchesAt: timestamp("hatches_at"),
  lastWarmed: timestamp("last_warmed"),
  /** When happiness, energy and health were last worked out. */
  statsAt: timestamp("stats_at").notNull().defaultNow(),
  ownerCaredAt: timestamp("owner_cared_at"),
  partnerCaredAt: timestamp("partner_cared_at"),
  coCarerId: varchar("co_carer_id")
  .references(() => users.id),
  lastFed: timestamp("last_fed"),
  lastPlayed: timestamp("last_played"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("pets_user_idx").on(t.userId),
  index("pets_co_carer_idx").on(t.coCarerId),
]);

export const chatMessages = pgTable("chat_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  senderId: varchar("sender_id").notNull().references(() => users.id),
  receiverId: varchar("receiver_id").references(() => users.id),
  roomId: text("room_id"), // for group chats
  content: text("content").notNull(),
  type: text("type").default("text"), // text, image, game_invite
  /** When the receiver saw it. */
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("chat_sender_receiver_idx").on(t.senderId, t.receiverId, t.createdAt),
  index("chat_created_idx").on(t.createdAt),
]);

export const games = pgTable("games", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  player1Id: varchar("player1_id").notNull().references(() => users.id),
  player2Id: varchar("player2_id").notNull().references(() => users.id),
  gameType: text("game_type").notNull(), // tic-tac-toe, rock-paper-scissors, cards
  gameState: json("game_state"),
  status: text("status").default("active"), // active, finished, abandoned
  winnerId: varchar("winner_id").references(() => users.id),
  currentTurn: varchar("current_turn").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("games_player1_idx").on(t.player1Id),
  index("games_player2_idx").on(t.player2Id),
]);

export const activities = pgTable("activities", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  type: text("type").notNull(), // memory_shared, friend_added, pet_fed, game_played
  description: text("description").notNull(),
  data: json("data"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("activities_user_created_idx").on(t.userId, t.createdAt)]);

// What a user should hear about. Things that belong together, such as several
// messages from one friend, share a key and are counted in one row.
export const notifications = pgTable("notifications", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  key: text("key").notNull(),
  type: text("type").$type<"chat" | "friend" | "game" | "memory" | "pet">().notNull(),
  /** Who caused it. */
  actorId: varchar("actor_id").references(() => users.id),
  /** Continues after the name of the actor, if there is one. */
  text: text("text").notNull(),
  /** The page to open. */
  link: text("link").notNull(),
  count: integer("count").notNull().default(1),
  readAt: timestamp("read_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  uniqueIndex("notifications_user_key_idx").on(t.userId, t.key),
  index("notifications_user_created_idx").on(t.userId, t.createdAt),
]);

// Browsers that show notifications while Glimmer is closed. They belong to a
// login session, so logging out also ends the notifications.
export const pushSubscriptions = pgTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  sessionId: varchar("session_id").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("push_subscriptions_user_idx").on(t.userId)]);

// Values that the server makes for itself once, such as its key for push messages.
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: json("value").notNull(),
});

export const contactMessages = pgTable("contact_messages", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  email: text("email").notNull(),
  category: text("category"),
  subject: text("subject"),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Answers to recent POST requests, so that a repeated one is not carried out twice.
export const handledRequests = pgTable("handled_requests", {
  userId: varchar("user_id").notNull(),
  key: varchar("key").notNull(),
  status: integer("status"), // empty while the first request is still running
  response: json("response"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  primaryKey({ columns: [t.userId, t.key] }),
  index("handled_requests_created_idx").on(t.createdAt),
]);

// Codes that were sent by email. A new account waits here until its address is
// confirmed, so made-up addresses never become users.
export const emailCodes = pgTable("email_codes", {
  id: varchar("id").primaryKey(),
  purpose: text("purpose").$type<"signup" | "reset" | "email">().notNull(),
  email: text("email").notNull(),
  codeHash: text("code_hash").notNull(),
  data: json("data").$type<{ userId?: string; username?: string; displayName?: string; passwordHash?: string }>(),
  tries: integer("tries").notNull().default(0),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("email_codes_expires_idx").on(t.expiresAt)]);

// Links with which someone invites a friend. Each one works for one person.
export const invites = pgTable("invites", {
  code: varchar("code").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [index("invites_user_idx").on(t.userId)]);

// Login sessions, read and written by connect-pg-simple. It is declared here so
// the migrations create it.
export const sessions = pgTable("session", {
  sid: varchar("sid").primaryKey(),
  sess: json("sess").notNull(),
  expire: timestamp("expire", { precision: 6 }).notNull(),
}, (t) => [index("IDX_session_expire").on(t.expire)]);

// Insert schemas
export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  role: true,
  emailVerifiedAt: true,
  currentStreak: true,
  longestStreak: true,
  memoriesCount: true,
  friendsCount: true,
  petLevel: true,
  avatar: true,
  timezone: true,
  lastActive: true,
  createdAt: true,
});

export const insertMemorySchema = createInsertSchema(memories).omit({
  id: true,
  createdAt: true,
});

export const insertFriendSchema = createInsertSchema(friends).omit({
  id: true,
  streakCount: true,
  lastInteraction: true,
  createdAt: true,
});

export const insertPetSchema = createInsertSchema(pets).omit({
  id: true,
  createdAt: true,
});

export const insertChatMessageSchema = createInsertSchema(chatMessages).omit({
  id: true,
  createdAt: true,
});

export const insertGameSchema = createInsertSchema(games).omit({
  id: true,
  createdAt: true,
});

export const insertActivitySchema = createInsertSchema(activities).omit({
  id: true,
  createdAt: true,
});

// Types
export type User = typeof users.$inferSelect;
/** A user as sent to their own browser: never includes the password hash. */
export type PublicUser = Omit<User, "password">;
/** What other people may see about a user. */
export type UserSummary = Pick<User, "id" | "username" | "displayName" | "avatar">;
export type EmailCode = typeof emailCodes.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Memory = typeof memories.$inferSelect;
export type InsertMemory = z.infer<typeof insertMemorySchema>;
export type Friend = typeof friends.$inferSelect;
export type InsertFriend = z.infer<typeof insertFriendSchema>;
export type Pet = typeof pets.$inferSelect;
export type InsertPet = z.infer<typeof insertPetSchema>;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertChatMessage = z.infer<typeof insertChatMessageSchema>;
export type Game = typeof games.$inferSelect;
export type InsertGame = z.infer<typeof insertGameSchema>;
export type Activity = typeof activities.$inferSelect;
export type InsertActivity = z.infer<typeof insertActivitySchema>;

export type Notification = typeof notifications.$inferSelect;
export type NewNotification = Pick<Notification, "key" | "type" | "text" | "link">;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;

export type Invite = typeof invites.$inferSelect;

// API response shapes
/** What anyone with an invitation link may see. */
export interface InviteView {
  name: string;
  /** Only a drawn picture. Photos are for friends. */
  avatar: string | null;
  /** The one who looks made this link. */
  mine: boolean;
  /** They are friends already. */
  friends: boolean;
}

export interface NotificationWithActor extends Notification {
  actor: UserSummary | null;
}

export interface FriendWithDetails extends Friend {
  friend: UserSummary;
  online: boolean;
}

export interface Conversation {
  friendshipId: string;
  friend: UserSummary;
  online: boolean;
  lastMessage: ChatMessage | null;
}

export interface PetWithPartner extends Pet {
  coCarePartner: UserSummary | null;
  /** Set until the pet has hatched. */
  egg: { ready: boolean; canWarmAt: Date | null } | null;
  /** Both carers looked after it within a day, so its bond grows faster. */
  togetherBonus: boolean;
}

/** A friend who could look after the pet too. */
export interface PartnerCandidate extends UserSummary {
  available: boolean;
}

export interface MemoryWithAuthor extends Memory {
  author: UserSummary;
}

export type DailyStats = Omit<typeof dailyStats.$inferSelect, "userId">;

/** One day in the graph. */
export interface DashboardDay extends DailyStats {
  status: "online" | "missed" | "today" | "before";
}

export interface DashboardData {
  user: PublicUser;
  memories: number;
  friends: number;
  petLevel: number;
  activities: Activity[];
  days: DashboardDay[];
  pet: PetWithPartner | null;
  /** The strongest friendships first. */
  closest: FriendWithDetails[];
  /** An older memory to look back on. */
  remember: MemoryWithAuthor | null;
  gamesWaiting: number;
  requestsWaiting: number;
}

export type ContactMessage = typeof contactMessages.$inferSelect;

export interface RouteStats {
  route: string;
  requests: number;
  errors: number;
  /** Response times in milliseconds. */
  p50: number;
  p95: number;
}

export interface AdminOverview {
  users: number;
  messages: ContactMessage[];
  routes: RouteStats[];
  upSince: Date;
}
