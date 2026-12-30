import type { Express } from "express";
import { z } from "zod";
import type { NewNotification, UserSummary } from "@shared/schema";
import { HttpError, authed } from "./http";
import { isPushService, pushKeys, pushTo } from "./push";
import { isLooking, sendTo } from "./realtime";
import { storage } from "./storage";

const PUSH_PAUSE_MS = 20_000;
const lastPush = new Map<string, number>();

/** Ten quick messages from one friend shouldn't make a phone buzz ten times. */
function pushedJustNow(id: string): boolean {
  const now = Date.now();
  if (now - (lastPush.get(id) ?? 0) < PUSH_PAUSE_MS) return true;
  if (lastPush.size > 5000) lastPush.clear();
  lastPush.set(id, now);
  return false;
}

/** Tells a user that something happened: in the app, and on their devices if they aren't looking at it. */
export async function notify(
  userId: string, actor: Pick<UserSummary, "id"> | null, values: NewNotification, { urgent = false } = {},
): Promise<void> {
  const notification = await storage.addNotification(userId, actor?.id ?? null, values);
  sendTo(userId, { type: "notification", notification, urgent });
  if (isLooking(userId) || (pushedJustNow(`${userId}:${values.key}`) && !urgent)) return;
  const name = notification.actor && (notification.actor.displayName || notification.actor.username);
  void pushTo(userId, {
    title: name ?? "Glimmer",
    body: notification.text,
    url: notification.link,
    tag: notification.key,
  });
}

/** A friend request that was answered or taken back is no news any more. */
export async function forgetFriendNews({ userId, friendId }: { userId: string; friendId: string }) {
  for (const [reader, actor] of [[userId, friendId], [friendId, userId]]) {
    if (await storage.deleteNotification(reader, `friend:${actor}`)) sendTo(reader, { type: "read" });
  }
}

/** Eggs hatch by themselves, so nobody's visit would bring up the news. */
export async function announceReadyEggs(): Promise<void> {
  for (const pet of await storage.getReadyEggs()) {
    const carers = [pet.userId, pet.coCarerId].filter((id) => id !== null);
    await Promise.all(carers.map((userId) => notify(userId, null, {
      key: `egg:${pet.id}`, type: "pet", text: "Your egg is ready to hatch! 🥚", link: "/pet",
    })));
  }
}

export function registerNotificationRoutes(app: Express) {
  app.get("/api/notifications", authed(async (req, res) => {
    res.json(await storage.getNotifications(req.user.id));
  }));

  /** With the link of a page, only what belongs to that page. */
  app.post("/api/notifications/read", authed(async (req, res) => {
    const { link } = z.object({ link: z.string().max(200).optional() }).parse(req.body);
    const friendId = link?.match(/^\/chat\/([^/?]+)$/)?.[1];
    if (friendId && await storage.markChatRead(req.user.id, friendId)) sendTo(friendId, { type: "seen", by: req.user.id });
    if (await storage.markNotificationsRead(req.user.id, link) > 0) sendTo(req.user.id, { type: "read" });
    res.sendStatus(204);
  }));

  app.get("/api/push/key", authed(async (_req, res) => {
    res.json({ key: (await pushKeys()).publicKey });
  }));

  app.post("/api/push", authed(async (req, res) => {
    const { endpoint, keys } = z.object({
      endpoint: z.string().max(1000),
      keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
    }).parse(req.body);
    if (!isPushService(endpoint)) throw new HttpError(400, "This browser's notifications aren't supported");
    await storage.savePushSubscription({ endpoint, userId: req.user.id, sessionId: req.sessionID, ...keys });
    res.sendStatus(204);
  }));

  app.delete("/api/push", authed(async (req, res) => {
    const { endpoint } = z.object({ endpoint: z.string().max(1000) }).parse(req.body);
    await storage.deletePushSubscription(endpoint, req.user.id);
    res.sendStatus(204);
  }));
}
