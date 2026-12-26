import type { Express } from "express";
import { z } from "zod";
import { displayNameSchema, newPasswordSchema, toPublicUser } from "./auth";
import { HttpError, authed, limiter } from "./http";
import { hashPassword, verifyPassword } from "./passwords";
import { closeUserSockets, sendTo } from "./realtime";
import { storage } from "./storage";

async function requirePassword(userId: string, password: string) {
  const user = await storage.getUser(userId);
  if (!user || !(await verifyPassword(password, user.password))) {
    throw new HttpError(403, "That password isn't right");
  }
}

export function registerAccountRoutes(app: Express) {
  const passwordLimit = limiter({
    minutes: 15,
    max: 10,
    onlyFailures: true,
    message: "Too many attempts. Please wait a few minutes and try again.",
  });
  const exportLimit = limiter({ minutes: 60, max: 5, message: "You've just downloaded your data. Please try again later." });

  app.patch("/api/account", authed(async (req, res) => {
    const { displayName } = z.object({ displayName: displayNameSchema }).parse(req.body);
    res.json(toPublicUser(await storage.setDisplayName(req.user.id, displayName)));
  }));

  /** Also logs out every other device, in case someone else knew the old password. */
  app.post("/api/account/password", passwordLimit, authed(async (req, res) => {
    const { currentPassword, newPassword } = z.object({
      currentPassword: z.string().max(200),
      newPassword: newPasswordSchema,
    }).parse(req.body);
    await requirePassword(req.user.id, currentPassword);
    await storage.setPassword(req.user.id, await hashPassword(newPassword));
    await storage.deleteSessions(req.user.id, req.sessionID);
    closeUserSockets(req.user.id, req.sessionID);
    res.json({ ok: true });
  }));

  app.get("/api/account/export", exportLimit, authed(async (req, res) => {
    const data = await storage.exportUser(req.user.id);
    res.attachment("glimmer-data.json").json({ exportedAt: new Date(), profile: req.user, ...data });
  }));

  app.delete("/api/account", passwordLimit, authed(async (req, res) => {
    const { password } = z.object({ password: z.string().max(200) }).parse(req.body);
    await requirePassword(req.user.id, password);
    const friendIds = await storage.deleteUser(req.user.id);
    closeUserSockets(req.user.id);
    for (const friendId of friendIds) {
      sendTo(friendId, { type: "friends" });
      sendTo(friendId, { type: "pet" });
    }
    await new Promise((resolve) => req.session.destroy(resolve));
    res.clearCookie("connect.sid").sendStatus(204);
  }));
}
