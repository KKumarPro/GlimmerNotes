import type { RequestHandler } from "express";
import { ServerResponse, type IncomingMessage, type Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import { z } from "zod";
import type { ServerEvent } from "@shared/events";
import { logError } from "./log";
import { storage } from "./storage";

// The socket carries events to the browser. Browsers act through the REST API,
// so every action goes through the same login and permission checks. They only
// use the socket to say what they are looking at, and that someone is typing.

interface Client {
  /** Whether someone looks at this tab. */
  visible: boolean;
  /** The game that this tab shows, with the other player. */
  game: { id: string; opponentId: string } | null;
  /** Counts what the browser says, so that it can't flood the server. */
  said: { count: number; since: number };
  socket: WebSocket;
  sessionId: string;
  alive: boolean;
}

/** One person can be connected from several tabs or devices. */
const clients = new Map<string, Set<Client>>();

export const isOnline = (userId: string) => clients.has(userId);

const someClient = (userId: string, test: (client: Client) => boolean) =>
  Array.from(clients.get(userId) ?? []).some(test);

/** Whether Glimmer is open in front of this person. */
export const isLooking = (userId: string) => someClient(userId, (client) => client.visible);

export const isInGame = (userId: string, gameId: string) =>
  someClient(userId, (client) => client.visible && client.game?.id === gameId);

export function sendTo(userId: string, event: ServerEvent) {
  const data = JSON.stringify(event);
  clients.get(userId)?.forEach(({ socket }) => {
    if (socket.readyState === WebSocket.OPEN) socket.send(data);
  });
}

export function closeSessionSockets(sessionId: string) {
  clients.forEach((set) => set.forEach((client) => {
    if (client.sessionId === sessionId) client.socket.close(4401, "Logged out");
  }));
}

/** Closes a user's connections, except those of one session if given. */
export function closeUserSockets(userId: string, exceptSessionId?: string) {
  clients.get(userId)?.forEach((client) => {
    if (client.sessionId !== exceptSessionId) client.socket.close(4401, "Logged out");
  });
}

async function announcePresence(userId: string) {
  try {
    const friends = await storage.getFriends(userId);
    friends
      .filter((f) => f.status === "accepted")
      .forEach((f) => sendTo(f.friend.id, { type: "friends" }));
  } catch (error) {
    logError("Could not announce presence", error);
  }
}

const clientEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("state"), visible: z.boolean(), gameId: z.string().max(64).nullable() }),
  z.object({ type: z.literal("typing"), to: z.string().max(64) }),
]);

const MOST_SAID = 40;
const SAID_WINDOW_MS = 10_000;

/** Tells the other player when someone comes to a game or goes away. */
function announceGame(userId: string, game: Client["game"], wasHere: boolean) {
  if (!game) return;
  const here = isInGame(userId, game.id);
  if (here !== wasHere) sendTo(game.opponentId, { type: "presence", gameId: game.id, here });
}

/** Friendships that were just looked up, because every few letters bring a "typing". */
const knownFriends = new Map<string, number>();
async function mayWriteTo(userId: string, friendId: string) {
  const pair = `${userId}:${friendId}`;
  if ((knownFriends.get(pair) ?? 0) > Date.now()) return true;
  if (!(await storage.areFriends(userId, friendId))) return false;
  if (knownFriends.size > 5000) knownFriends.clear();
  knownFriends.set(pair, Date.now() + 60_000);
  return true;
}

async function hear(client: Client, userId: string, raw: string) {
  const now = Date.now();
  if (now - client.said.since > SAID_WINDOW_MS) client.said = { count: 0, since: now };
  client.said.count += 1;
  if (client.said.count > MOST_SAID) return;

  let message: unknown;
  try { message = JSON.parse(raw); } catch { return; }
  const { data: event } = clientEvent.safeParse(message);
  if (!event) return;

  if (event.type === "typing") {
    if (isOnline(event.to) && await mayWriteTo(userId, event.to)) sendTo(event.to, { type: "typing", from: userId });
    return;
  }

  let game = client.game?.id === event.gameId ? client.game : null;
  if (event.gameId && !game) {
    const found = await storage.getGame(event.gameId);
    // Strangers can't find out who is playing.
    if (found?.player1Id === userId) game = { id: found.id, opponentId: found.player2Id };
    else if (found?.player2Id === userId) game = { id: found.id, opponentId: found.player1Id };
  }
  if (!clients.get(userId)?.has(client)) return;
  const before = client.game;
  const games = before && before.id !== game?.id ? [before, game] : [game];
  const wasHere = games.map((entry) => entry !== null && isInGame(userId, entry.id));
  client.visible = event.visible;
  client.game = game;
  games.forEach((entry, i) => announceGame(userId, entry, wasHere[i]));
  if (game) sendTo(userId, { type: "presence", gameId: game.id, here: isInGame(game.opponentId, game.id) });
}

function connect(socket: WebSocket, userId: string, sessionId: string) {
  const client: Client = {
    socket, sessionId, alive: true, visible: false, game: null, said: { count: 0, since: Date.now() },
  };
  // One after the other, so that an older state never overwrites a newer one.
  let hearing = Promise.resolve();
  socket.on("message", (raw) => {
    hearing = hearing.then(() => hear(client, userId, String(raw)))
      .catch((error) => logError("Could not handle a WebSocket message", error));
  });
  const existing = clients.get(userId);
  if (existing) {
    existing.add(client);
  } else {
    clients.set(userId, new Set([client]));
    void announcePresence(userId);
  }

  socket.on("pong", () => { client.alive = true; });
  socket.on("error", (error) => logError("WebSocket error", error));
  socket.on("close", () => {
    const set = clients.get(userId);
    const wasHere = client.game !== null && isInGame(userId, client.game.id);
    set?.delete(client);
    announceGame(userId, client.game, wasHere);
    if (set?.size === 0) {
      clients.delete(userId);
      void announcePresence(userId);
    }
  });
}

function isSameOrigin(req: IncomingMessage): boolean {
  try {
    return new URL(req.headers.origin ?? "").host === req.headers.host;
  } catch {
    return false;
  }
}

export function setupRealtime(server: Server, sessionMiddleware: RequestHandler) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });

  server.on("upgrade", (req, socket, head) => {
    // Other paths belong to Vite's hot reload in development.
    if (new URL(req.url ?? "/", "http://localhost").pathname !== "/ws") return;

    const reject = () => {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
      socket.destroy();
    };
    if (!isSameOrigin(req)) return reject();

    sessionMiddleware(req as any, new ServerResponse(req) as any, (error?: unknown) => {
      const { session, sessionID } = req as any;
      const userId: string | undefined = session?.passport?.user;
      if (error || !userId) return reject();
      wss.handleUpgrade(req, socket, head, (ws) => connect(ws, userId, sessionID));
    });
  });

  // Drops connections that died without closing, such as a laptop going to sleep.
  const heartbeat = setInterval(() => {
    clients.forEach((set) => set.forEach((client) => {
      if (!client.alive) return client.socket.terminate();
      client.alive = false;
      client.socket.ping();
    }));
  }, 30_000);
  heartbeat.unref();

  server.on("close", () => clearInterval(heartbeat));
}

export function closeAllSockets() {
  clients.forEach((set) => set.forEach(({ socket }) => socket.terminate()));
}
