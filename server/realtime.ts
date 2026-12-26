import type { RequestHandler } from "express";
import { ServerResponse, type IncomingMessage, type Server } from "http";
import { WebSocket, WebSocketServer } from "ws";
import type { ServerEvent } from "@shared/events";
import { logError } from "./log";
import { storage } from "./storage";

// The socket only carries server-to-browser events. Browsers act through the
// REST API, so every action goes through the same login and permission checks.

interface Client {
  socket: WebSocket;
  sessionId: string;
  alive: boolean;
}

/** One person can be connected from several tabs or devices. */
const clients = new Map<string, Set<Client>>();

export const isOnline = (userId: string) => clients.has(userId);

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

function connect(socket: WebSocket, userId: string, sessionId: string) {
  const client: Client = { socket, sessionId, alive: true };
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
    set?.delete(client);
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
