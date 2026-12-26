import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, boolean, json, index, primaryKey } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  password: text("password").notNull(),
  displayName: text("display_name"),
  role: text("role").$type<"user" | "admin">().notNull().default("user"),
  currentStreak: integer("current_streak").default(0),
  longestStreak: integer("longest_streak").default(0),
  memoriesCount: integer("memories_count").default(0),
  friendsCount: integer("friends_count").default(0),
  petLevel: integer("pet_level").default(1),
  lastActive: timestamp("last_active").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const memories = pgTable("memories", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  content: text("content"),
  type: text("type").notNull(), // text, image, video
  starPosition: json("star_position").$type<{x: number, y: number, z: number}>(),
  isPublic: boolean("is_public").default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("memories_user_created_idx").on(t.userId, t.createdAt)]);

export const friends = pgTable("friends", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  userId: varchar("user_id").notNull().references(() => users.id),
  friendId: varchar("friend_id").notNull().references(() => users.id),
  status: text("status").notNull().default("pending"), // pending, accepted, blocked
  streakCount: integer("streak_count").default(0),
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
  species: text("species").notNull().default("Cosmic Fairy"),
  level: integer("level").default(1),
  happiness: integer("happiness").default(50),
  energy: integer("energy").default(50),
  bond: integer("bond").default(30),
  mood: text("mood").default("Neutral"),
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
  currentStreak: true,
  longestStreak: true,
  memoriesCount: true,
  friendsCount: true,
  petLevel: true,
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
export type UserSummary = Pick<User, "id" | "username" | "displayName">;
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

// API response shapes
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
}

export interface DashboardData {
  user: PublicUser;
  memories: number;
  friends: number;
  petLevel: number;
  activities: Activity[];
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
