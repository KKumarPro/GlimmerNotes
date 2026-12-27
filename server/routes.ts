import type { Express } from "express";
import { createServer, type Server } from "http";
import { z } from "zod";
import { FRIENDSHIP_POINTS, friendshipLevel } from "@shared/friendship";
import { GAMES, GAME_TYPES, type GameType } from "@shared/games";
import type { DashboardData, DashboardDay, Game, PartnerCandidate, PetWithPartner, PublicUser, UserSummary } from "@shared/schema";
import { addDays, dayOf } from "@shared/streaks";
import { registerAccountRoutes } from "./account";
import { registerAdminRoutes } from "./admin";
import { generateChatbotResponse, petReaction, withoutPhotos } from "./ai";
import { setupAuth } from "./auth";
import { InvalidMove, applyMove, canPlay, firstTurn, initialState, viewGame } from "./games";
import { HttpError, authed, handle, limiter } from "./http";
import { idempotent } from "./idempotency";
import { PET_ACTIONS, PetNotReady, careFor, hatchEgg, petFacts, viewPet, warmEgg } from "./pets";
import { notify, registerNotificationRoutes } from "./notify";
import { isInGame, isOnline, sendTo, setupRealtime } from "./realtime";
import { storage } from "./storage";

const text = (label: string, max: number) =>
  z.string().trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const memorySchema = z.object({
  title: text("Title", 200),
  // Room for a compressed photo, which is embedded as a data URL.
  content: text("Description", 2_000_000),
  type: z.enum(["text", "photo"]),
  starPosition: z.object({ x: z.number(), y: z.number(), z: z.number() }).nullish(),
  /** Nobody else, every friend, or the id of one friend. */
  shareWith: z.string().max(64).default("nobody"),
});

const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

const contactSchema = z.object({
  name: text("Name", 100),
  email: z.string().trim().max(254).email("Please enter a valid email address"),
  category: z.string().trim().max(50).optional(),
  subject: z.string().trim().max(200).optional(),
  message: text("Message", 5000),
});

const usernameSchema = z.object({ username: text("Username", 30) });

const nameOf = (user: UserSummary) => user.displayName || user.username;

const otherPlayer = (game: Game, userId: string) =>
  game.player1Id === userId ? game.player2Id : game.player1Id;

async function gameFor(game: Game, userId: string) {
  const opponent = await storage.getUserSummary(otherPlayer(game, userId));
  if (!opponent) throw new HttpError(404, "Game not found");
  return viewGame(game, userId, opponent);
}

async function petWithPartner(userId: string): Promise<PetWithPartner | null> {
  const pet = await storage.getPet(userId);
  if (!pet) return null;
  // Each carer sees the other one, not themselves.
  const partnerId = pet.coCarerId === userId ? pet.userId : pet.coCarerId;
  const coCarePartner = partnerId ? (await storage.getUserSummary(partnerId)) ?? null : null;
  return viewPet(pet, coCarePartner);
}

const petName = z.string().trim().min(1, "Give it a name").max(20, "That name is too long");

/** Turns "it's too tired" and the like into an answer for the carer. */
const explainPet = (error: unknown): never => {
  throw error instanceof PetNotReady ? new HttpError(400, error.message) : error;
};

const DASHBOARD_DAYS = 14;

/** The last days, also those on which someone wasn't here. */
async function dashboardDays(user: PublicUser): Promise<DashboardDay[]> {
  const today = dayOf(new Date(), user.timezone);
  const joined = user.createdAt ? dayOf(user.createdAt, user.timezone) : today;
  const first = addDays(today, 1 - DASHBOARD_DAYS);
  const stats = new Map((await storage.getDailyStats(user.id, first)).map((day) => [day.day, day]));
  return Array.from({ length: DASHBOARD_DAYS }, (_, i) => {
    const day = addDays(first, i);
    const found = stats.get(day);
    return {
      ...(found ?? { day, messages: 0, memories: 0, care: 0, games: 0 }),
      status: day === today ? "today" : found ? "online" : day < joined ? "before" : "missed",
    };
  });
}

/**
 * What the assistant may know about a user. This goes to the AI service, so it
 * leaves out friends' names, and memories unless the user asks about them.
 */
async function factsAbout(user: PublicUser, question: string): Promise<string> {
  const [friends, pet, memoryCount, memories] = await Promise.all([
    storage.getFriends(user.id),
    storage.getPet(user.id),
    storage.countMemories(user.id),
    /insight|my memor/i.test(question) ? storage.getOwnMemories(user.id, 5) : [],
  ]);
  const accepted = friends.filter((f) => f.status === "accepted");
  return JSON.stringify({
    dailyStreak: user.currentStreak ?? 0,
    longestStreak: user.longestStreak ?? 0,
    friends: accepted.length,
    friendshipStreaks: accepted.map((f) => f.streakCount ?? 0).sort((a, b) => b - a).slice(0, 10),
    friendshipScores: accepted.map((f) => f.points).sort((a, b) => b - a).slice(0, 10)
      .map((points) => ({ points, level: friendshipLevel(points).name })),
    requestsWaiting: friends.filter((f) => f.status === "pending" && f.friendId === user.id).length,
    pet: pet && petFacts(pet),
    memoriesSaved: memoryCount,
    ...(memories.length > 0 && {
      latestMemories: memories.map((m) => ({
        title: m.title, text: withoutPhotos(m.content).slice(0, 300), date: m.createdAt,
      })),
    }),
  });
}

export function registerRoutes(app: Express): Server {
  const httpServer = createServer(app);
  setupRealtime(httpServer, setupAuth(app));
  app.use("/api", idempotent);
  registerAccountRoutes(app);
  registerAdminRoutes(app);
  registerNotificationRoutes(app);

  const petLimit = limiter({ minutes: 1, max: 30, message: "Slow down a little and try again in a minute." });
  // One person must not use up the AI quota that everybody shares.
  const chatbotLimits = [
    limiter({ minutes: 1, max: 6, message: "Slow down a little and try again in a minute." }),
    limiter({ minutes: 24 * 60, max: 40, message: "You've asked a lot today! Please come back tomorrow." }),
  ];
  const memoryLimit = limiter({ minutes: 60, max: 60, message: "That's a lot of memories at once. Please try again later." });
  const nudgeLimit = limiter({
    minutes: 1, max: 1, onlySuccesses: true, message: "You've just reminded them. Give them a minute!",
    key: (req) => `${req.user?.id}:${req.params.id}`,
  });
  const contactLimit = limiter({ minutes: 60, max: 5, message: "You've sent several messages already. Please try again later." });

  // ---- Memories ----

  app.get("/api/memories", authed(async (req, res) => {
    const { limit, offset } = pageSchema.parse(req.query);
    res.json(await storage.getMemories(req.user.id, limit, offset));
  }));

  app.post("/api/memories", memoryLimit, authed(async (req, res) => {
    const { shareWith, ...values } = memorySchema.parse(req.body);
    const friends = shareWith === "nobody" ? [] : (await storage.getFriends(req.user.id))
      .filter((f) => f.status === "accepted" && (shareWith === "friends" || f.friend.id === shareWith))
      .map((f) => f.friend);
    if (friends.length === 0 && shareWith !== "nobody" && shareWith !== "friends") {
      throw new HttpError(403, "You can only share memories with your friends");
    }
    const memory = await storage.createMemory({
      ...values,
      userId: req.user.id,
      isPublic: shareWith === "friends",
      sharedWithId: shareWith === "friends" ? null : friends[0]?.id ?? null,
    });
    await Promise.all([
      storage.logActivity({
        userId: req.user.id,
        type: "memory_shared",
        description: `${friends.length ? "Shared" : "Added"} a memory: ${memory.title}`,
        data: { memoryId: memory.id },
      }),
      storage.countToday(req.user, "memories"),
      ...friends.map((friend) => storage.strengthenFriendship(req.user.id, friend.id, FRIENDSHIP_POINTS.memory)),
    ]);
    await Promise.all(friends.map((friend) => {
      sendTo(friend.id, { type: "memory" });
      return notify(friend.id, req.user, {
        key: `memory:${memory.id}`, type: "memory", text: `shared a memory: ${memory.title}`, link: `/memory-orb?memory=${memory.id}`,
      });
    }));
    const { id, username, displayName, avatar } = req.user;
    res.status(201).json({ ...memory, author: { id, username, displayName, avatar } });
  }));

  app.get("/api/memories/:id", authed(async (req, res) => {
    const memory = await storage.getMemory(req.params.id, req.user.id);
    if (!memory) throw new HttpError(404, "Memory not found");
    res.json(memory);
  }));

  app.delete("/api/memories/:id", authed(async (req, res) => {
    if (!(await storage.deleteMemory(req.params.id, req.user.id))) {
      throw new HttpError(404, "Memory not found");
    }
    res.sendStatus(204);
  }));

  // ---- Friends ----

  /** A request that was answered or taken back is no news any more. */
  async function forgetFriendNews({ userId, friendId }: { userId: string; friendId: string }) {
    for (const [reader, actor] of [[userId, friendId], [friendId, userId]]) {
      if (await storage.deleteNotification(reader, `friend:${actor}`)) sendTo(reader, { type: "read" });
    }
  }

  app.get("/api/friends", authed(async (req, res) => {
    const friends = await storage.getFriends(req.user.id);
    res.json(friends.map((f) => ({
      ...f,
      online: f.status === "accepted" && isOnline(f.friend.id),
    })));
  }));

  app.get("/api/friends/conversations", authed(async (req, res) => {
    const conversations = await storage.getConversations(req.user.id);
    res.json(conversations.map((c) => ({ ...c, online: isOnline(c.friend.id) })));
  }));

  app.post("/api/friends", authed(async (req, res) => {
    const { username } = usernameSchema.parse(req.body);
    const friend = await storage.getUserByUsername(username);
    if (!friend) throw new HttpError(404, `No one here is called "${username}"`);
    if (friend.id === req.user.id) throw new HttpError(400, "You can't add yourself");

    const existing = await storage.getFriendship(req.user.id, friend.id);
    if (existing?.status === "accepted") throw new HttpError(400, "You're already friends");
    if (existing?.status === "pending") {
      throw new HttpError(400, existing.userId === req.user.id
        ? "You've already sent them a request"
        : "They've already sent you a request. Accept it below!");
    }
    if (existing) throw new HttpError(400, "You can't send this person a request");

    const friendship = await storage.createFriendRequest(req.user.id, friend.id);
    if (!friendship) throw new HttpError(400, "There is already a request between you two");
    sendTo(friend.id, { type: "friends" });
    await notify(friend.id, req.user, {
      key: `friend:${req.user.id}`, type: "friend", text: "wants to be your friend", link: "/friends",
    });
    res.status(201).json(friendship);
  }));

  app.patch("/api/friends/:id", authed(async (req, res) => {
    z.object({ status: z.literal("accepted") }).parse(req.body);
    const friendship = await storage.acceptFriendRequest(req.params.id, req.user.id);
    if (!friendship) throw new HttpError(404, "Friend request not found");

    await Promise.all([friendship.userId, friendship.friendId].map((userId) =>
      storage.logActivity({
        userId,
        type: "friend_added",
        description: "Connected with a new friend",
        data: { friendshipId: friendship.id },
      })));
    sendTo(friendship.userId, { type: "friends" });
    await forgetFriendNews(friendship);
    await notify(friendship.userId, req.user, {
      key: `friend:${req.user.id}`, type: "friend", text: "accepted your friend request 🎉", link: "/friends",
    });
    res.json(friendship);
  }));

  app.delete("/api/friends/:id", authed(async (req, res) => {
    const friendship = await storage.removeFriendship(req.params.id, req.user.id);
    if (!friendship) throw new HttpError(404, "Friendship not found");
    const otherId = friendship.userId === req.user.id ? friendship.friendId : friendship.userId;
    await forgetFriendNews(friendship);
    sendTo(otherId, { type: "friends" });
    sendTo(otherId, { type: "pet" });
    res.sendStatus(204);
  }));

  // ---- Pet ----

  /** Caring for a shared pet is something two friends do together. */
  async function tellPartner(pet: { userId: string; coCarerId: string | null }, user: PublicUser, news?: string) {
    if (!pet.coCarerId) return;
    const partnerId = pet.coCarerId === user.id ? pet.userId : pet.coCarerId;
    await storage.strengthenFriendship(user.id, partnerId, FRIENDSHIP_POINTS.care);
    sendTo(partnerId, { type: "pet" });
    if (news) await notify(partnerId, user, { key: "pet", type: "pet", text: news, link: "/pet" });
  }

  app.get("/api/pet", authed(async (req, res) => {
    res.json(await petWithPartner(req.user.id));
  }));

  app.post("/api/pet/warm", petLimit, authed(async (req, res) => {
    const current = await storage.getPet(req.user.id);
    const pet = current && await storage.updatePet(current.id, (p) => warmEgg(p)).catch(explainPet);
    if (!pet) throw new HttpError(404, "Pet not found");
    await Promise.all([
      storage.logActivity({ userId: req.user.id, type: "pet_interaction", description: "Kept the egg warm", data: { action: "warm" } }),
      storage.countToday(req.user, "care"),
    ]);
    await tellPartner(pet, req.user);
    res.json(await petWithPartner(req.user.id));
  }));

  app.post("/api/pet/hatch", petLimit, authed(async (req, res) => {
    const { name } = z.object({ name: petName.optional() }).parse(req.body);
    const current = await storage.getPet(req.user.id);
    const pet = current && await storage.updatePet(current.id, (p) => hatchEgg(p, name)).catch(explainPet);
    if (!pet) throw new HttpError(404, "Pet not found");
    const carers = [pet.userId, pet.coCarerId].filter((id) => id !== null);
    await Promise.all(carers.map((userId) => storage.logActivity({
      userId, type: "pet_interaction", description: `${pet.name} hatched from its egg!`, data: { action: "hatch" },
    })));
    await tellPartner(pet, req.user, `hatched your egg! Say hello to ${pet.name} 🐣`);
    res.json(await petWithPartner(req.user.id));
  }));

  app.patch("/api/pet", petLimit, authed(async (req, res) => {
    const { name } = z.object({ name: petName }).parse(req.body);
    const pet = await storage.getPet(req.user.id);
    if (!pet || pet.hatchesAt) throw new HttpError(400, "You can name your pet when it hatches");
    await storage.updatePet(pet.id, () => ({ name }));
    await tellPartner(pet, req.user);
    res.json(await petWithPartner(req.user.id));
  }));

  /** Friends to choose a co-care partner from. */
  app.get("/api/pet/partners", authed(async (req, res) => {
    const friends = (await storage.getFriends(req.user.id)).filter((f) => f.status === "accepted").map((f) => f.friend);
    const busy = await storage.getCoCarers(friends.map((friend) => friend.id));
    res.json(friends.map((friend): PartnerCandidate => ({ ...friend, available: !busy.has(friend.id) })));
  }));

  app.post("/api/pet/action", petLimit, authed(async (req, res) => {
    const { action } = z.object({ action: z.enum(PET_ACTIONS) }).parse(req.body);
    const current = await storage.getPet(req.user.id);
    const pet = current && await storage.updatePet(current.id, (p) => careFor(p, action, req.user.id)).catch(explainPet);
    if (!pet) throw new HttpError(404, "Pet not found");

    const verbs = { feed: "Fed", play: "Played with", sleep: "Tucked in", exercise: "Exercised with" };
    await Promise.all([
      storage.logActivity({
        userId: req.user.id,
        type: "pet_interaction",
        description: `${verbs[action]} ${pet.name}`,
        data: { action },
      }),
      storage.countToday(req.user, "care"),
    ]);
    await tellPartner(pet, req.user);
    res.json({ pet, response: petReaction(pet, action), leveledUp: (pet.level ?? 1) > (current.level ?? 1) });
  }));

  app.post("/api/pet/co-care", authed(async (req, res) => {
    const { friendId } = z.object({ friendId: z.string().max(64) }).parse(req.body);
    if (!(await storage.areFriends(req.user.id, friendId))) {
      throw new HttpError(400, "You can only share your pet with a friend");
    }
    const problem = await storage.sharePet(req.user.id, friendId);
    if (problem) throw new HttpError(400, problem);
    sendTo(friendId, { type: "pet" });
    await notify(friendId, req.user, {
      key: "pet", type: "pet", text: "chose you as their co-care partner. You now look after one pet together! 💜", link: "/pet",
    });
    res.json(await petWithPartner(req.user.id));
  }));

  app.delete("/api/pet/co-care", authed(async (req, res) => {
    const pet = await storage.getPet(req.user.id);
    if (!pet?.coCarerId) throw new HttpError(400, "You aren't sharing a pet");
    const partnerId = pet.coCarerId === req.user.id ? pet.userId : pet.coCarerId;
    await storage.updatePet(pet.id, () => ({ coCarerId: null, partnerCaredAt: null }));
    sendTo(partnerId, { type: "pet" });
    res.json(await petWithPartner(req.user.id));
  }));

  // ---- Chat ----

  app.get("/api/chat/:friendId", authed(async (req, res) => {
    res.json(await storage.getChatMessages(req.user.id, req.params.friendId));
  }));

  app.post("/api/chat/:friendId", authed(async (req, res) => {
    const { content } = z.object({ content: text("Message", 2000) }).parse(req.body);
    const { friendId } = req.params;
    if (!(await storage.areFriends(req.user.id, friendId))) {
      throw new HttpError(403, "You can only message your friends");
    }
    const message = await storage.createChatMessage(req.user.id, friendId, content);
    // Streaks first: browsers reload them when the event arrives.
    await Promise.all([
      storage.strengthenFriendship(req.user.id, friendId, FRIENDSHIP_POINTS.message),
      storage.countToday(req.user, "messages"),
    ]);
    // Also sent to the sender, whose other tabs should show it.
    sendTo(friendId, { type: "chat", message });
    sendTo(req.user.id, { type: "chat", message });
    await notify(friendId, req.user, {
      key: `chat:${req.user.id}`, type: "chat", text: "sent you a message", link: `/chat/${req.user.id}`,
    });
    res.status(201).json(message);
  }));

  // ---- Games ----

  app.get("/api/games", authed(async (req, res) => {
    const games = await storage.getActiveGames(req.user.id);
    const opponents = await storage.getUserSummaries(games.map((game) => otherPlayer(game, req.user.id)));
    res.json(games.map((game) => viewGame(game, req.user.id, opponents.get(otherPlayer(game, req.user.id))!)));
  }));

  app.post("/api/games", authed(async (req, res) => {
    const { gameType, opponentId } = z.object({
      gameType: z.enum(GAME_TYPES),
      opponentId: z.string(),
    }).parse(req.body);
    if (!(await storage.areFriends(req.user.id, opponentId))) {
      throw new HttpError(403, "You can only play with your friends");
    }
    const game = await storage.createGame({
      gameType,
      player1Id: req.user.id,
      player2Id: opponentId,
      gameState: initialState(gameType, req.user.id, opponentId),
      currentTurn: firstTurn(gameType, req.user.id),
    });
    sendTo(opponentId, { type: "game", gameId: game.id });
    await notify(opponentId, req.user, {
      key: `game:${game.id}`, type: "game", text: `invited you to play ${GAMES[gameType].label} 🎮`, link: `/games/${game.id}`,
    });
    res.status(201).json(await gameFor(game, req.user.id));
  }));

  /** Rejects people who are not in the game, without revealing that it exists. */
  const requirePlayer = async (gameId: string, userId: string) => {
    const game = await storage.getGame(gameId);
    if (!game || (game.player1Id !== userId && game.player2Id !== userId)) {
      throw new HttpError(404, "Game not found");
    }
    return game;
  };

  app.get("/api/games/:id", authed(async (req, res) => {
    res.json(await gameFor(await requirePlayer(req.params.id, req.user.id), req.user.id));
  }));

  app.post("/api/games/:id/move", authed(async (req, res) => {
    const { id: gameId } = await requirePlayer(req.params.id, req.user.id);
    const game = await storage.updateGame(gameId, (g) => applyMove(g, req.user.id, req.body?.move))
      .catch((error) => {
        throw error instanceof InvalidMove ? new HttpError(400, error.message) : error;
      });
    if (!game) throw new HttpError(404, "Game not found");

    const opponentId = otherPlayer(game, req.user.id);
    await storage.strengthenFriendship(req.user.id, opponentId, game.status === "finished" ? FRIENDSHIP_POINTS.game : 0);
    if (game.status === "finished") {
      await storage.countToday(req.user, "games");
      const opponent = await storage.getUser(opponentId);
      if (opponent) await storage.countToday(opponent, "games");
      const { label, together } = GAMES[game.gameType as GameType];
      await Promise.all([req.user.id, opponentId].map((userId) => storage.logActivity({
        userId,
        type: "game_played",
        description: `${together ? "Finished" : game.winnerId === userId ? "Won" : game.winnerId ? "Lost" : "Drew"} a game of ${label}`,
        data: { gameId },
      })));
    }
    sendTo(opponentId, { type: "game", gameId });
    // Someone who has the game open sees the move anyway.
    if (!isInGame(opponentId, gameId)) {
      const { label } = GAMES[game.gameType as GameType];
      const text =
        game.status === "finished" ? `finished ${label}. See how it ended!`
        : canPlay(game, opponentId) ? `has played. It's your turn in ${label}`
        : null;
      if (text) await notify(opponentId, req.user, { key: `game:${gameId}`, type: "game", text, link: `/games/${gameId}` });
    }
    res.json(await gameFor(game, req.user.id));
  }));

  /** A friendly reminder for someone who keeps the other one waiting. */
  app.post("/api/games/:id/nudge", nudgeLimit, authed(async (req, res) => {
    const game = await requirePlayer(req.params.id, req.user.id);
    const opponentId = otherPlayer(game, req.user.id);
    if (!canPlay(game, opponentId)) throw new HttpError(400, "They have nothing to do right now");
    await notify(opponentId, req.user, {
      key: `game:${game.id}`, type: "game", text: `is waiting for you in ${GAMES[game.gameType as GameType].label} 👋`, link: `/games/${game.id}`,
    }, { urgent: true });
    res.sendStatus(204);
  }));

  app.post("/api/games/:id/leave", authed(async (req, res) => {
    const { id: gameId } = await requirePlayer(req.params.id, req.user.id);
    let left = false;
    const game = await storage.updateGame(gameId, (g) =>
      (left = g.status === "active")
        ? { status: "abandoned", winnerId: otherPlayer(g, req.user.id), currentTurn: null }
        : { status: g.status });
    if (!game) throw new HttpError(404, "Game not found");
    const opponentId = otherPlayer(game, req.user.id);
    sendTo(opponentId, { type: "game", gameId });
    if (left) {
      await notify(opponentId, req.user, {
        key: `game:${gameId}`, type: "game", text: `left ${GAMES[game.gameType as GameType].label}`, link: `/games/${gameId}`,
      });
    }
    res.json(await gameFor(game, req.user.id));
  }));

  // ---- Dashboard, assistant and contact ----

  app.get("/api/activities", authed(async (req, res) => {
    res.json(await storage.getActivities(req.user.id, 20));
  }));

  app.get("/api/dashboard", authed(async (req, res) => {
    const { user } = req;
    const [memories, friends, pet, activities, days, remember, games] = await Promise.all([
      storage.countMemories(user.id),
      storage.getFriends(user.id),
      petWithPartner(user.id),
      storage.getActivities(user.id, 8),
      dashboardDays(user),
      storage.getMemoryToRemember(user.id, dayOf(new Date(), user.timezone)),
      storage.getActiveGames(user.id),
    ]);
    const accepted = friends.filter((f) => f.status === "accepted");
    const data: DashboardData = {
      user, memories, activities, days, pet,
      friends: accepted.length,
      petLevel: pet?.level ?? 1,
      closest: accepted
        .map((f) => ({ ...f, online: isOnline(f.friend.id) }))
        .sort((a, b) => b.points - a.points)
        .slice(0, 4),
      remember: remember ?? null,
      gamesWaiting: games.filter((game) => canPlay(game, user.id)).length,
      requestsWaiting: friends.filter((f) => f.status === "pending" && f.friendId === user.id).length,
    };
    res.json(data);
  }));

  app.post("/api/chatbot", chatbotLimits, authed(async (req, res) => {
    const { message, history } = z.object({
      message: text("Message", 1000),
      history: z.array(z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(4000),
      })).max(6).default([]),
    }).parse(req.body);
    res.json({ response: await generateChatbotResponse(message, history, await factsAbout(req.user, message)) });
  }));

  app.post("/api/contact", contactLimit, handle(async (req, res) => {
    await storage.createContactMessage(contactSchema.parse(req.body));
    res.sendStatus(201);
  }));

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "Not found")));

  return httpServer;
}
