import type { Express } from "express";
import { randomBytes } from "crypto";
import { z } from "zod";
import { AVATARS } from "@shared/avatars";
import { codeSchema, displayNameSchema, emailSchema, mailLimits, newPasswordSchema, requireStrongPassword, toPublicUser } from "./auth";
import { checkEmailAddress, normalEmail } from "./email-address";
import { sendCode, useCode } from "./email-codes";
import { HttpError, authed, limiter } from "./http";
import { canSendMail } from "./mail";
import { hashPassword, verifyPassword } from "./passwords";
import { closeUserSockets, sendTo } from "./realtime";
import { storage } from "./storage";

async function requirePassword(userId: string, password: string) {
  const user = await storage.getUser(userId);
  if (!user || !(await verifyPassword(password, user.password))) {
    throw new HttpError(403, "That password isn't right");
  }
}

async function requireFreeEmail(email: string, userId: string) {
  const owner = await storage.getUserByEmail(email);
  if (owner && owner.id !== userId) throw new HttpError(400, "Another account already uses this email");
}

/** What a picture really is, whatever it claims to be. */
function pictureType(start: Buffer): string | null {
  if (start.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (start.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  return start.toString("latin1", 0, 4) === "RIFF" && start.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : null;
}

export function registerAccountRoutes(app: Express) {
  const avatarLimit = limiter({ minutes: 60, max: 30, message: "You've changed your picture a lot. Please try again later." });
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

  /** Sends a code to a new address, or to the present one if it was never confirmed. */
  app.post("/api/account/email", passwordLimit, mailLimits, authed(async (req, res) => {
    const { email, password } = z.object({ email: emailSchema, password: z.string().max(200) }).parse(req.body);
    await requirePassword(req.user.id, password);
    if (email === normalEmail(req.user.email) && req.user.emailVerifiedAt) {
      throw new HttpError(400, "This address is already confirmed");
    }
    await checkEmailAddress(email);
    await requireFreeEmail(email, req.user.id);
    if (!canSendMail()) throw new HttpError(503, "We can't send emails right now. Please try again later.");
    res.json({ id: await sendCode({ purpose: "email", email, data: { userId: req.user.id } }), email });
  }));

  app.post("/api/account/email/verify", passwordLimit, authed(async (req, res) => {
    const { id, code } = codeSchema.parse(req.body);
    const { email, data } = await useCode(id, "email", code);
    if (data?.userId !== req.user.id) throw new HttpError(400, "Please start again.");
    await requireFreeEmail(email, req.user.id);
    res.json(toPublicUser(await storage.setVerifiedEmail(req.user.id, email)));
  }));

  /** Browsers send a small square picture, see lib/photos.ts. */
  app.put("/api/account/avatar", avatarLimit, authed(async (req, res) => {
    const { photo, preset } = z.object({
      photo: z.string().max(200_000, "That picture is too large").optional(),
      preset: z.number().int().min(0).max(AVATARS.length - 1).optional(),
    }).parse(req.body);
    let user;
    if (photo !== undefined) {
      const [, type, data] = photo.match(/^data:(image\/(?:webp|jpeg|png));base64,([A-Za-z0-9+/]+=*)$/) ?? [];
      if (!data || pictureType(Buffer.from(data.slice(0, 24), "base64")) !== type) {
        throw new HttpError(400, "Please choose a JPEG, PNG or WebP picture");
      }
      // A new name each time, so browsers may keep the picture for ever.
      user = await storage.setAvatar(req.user.id, `photo:${randomBytes(6).toString("hex")}`, { type, data });
    } else {
      user = await storage.setAvatar(req.user.id, preset === undefined ? null : `preset:${preset}`);
    }
    for (const { friend } of await storage.getFriends(req.user.id)) sendTo(friend.id, { type: "friends" });
    res.json(toPublicUser(user));
  }));

  /** The photo of oneself, or of someone with a friendship or a request. */
  app.get("/api/avatars/:userId", authed(async (req, res) => {
    const { userId } = req.params;
    const allowed = userId === req.user.id || await storage.getFriendship(req.user.id, userId);
    const photo = allowed && await storage.getAvatarPhoto(userId);
    if (!photo) throw new HttpError(404, "No picture");
    res.set("Cache-Control", "private, max-age=31536000, immutable").type(photo.type).send(Buffer.from(photo.data, "base64"));
  }));

  /** Also logs out every other device, in case someone else knew the old password. */
  app.post("/api/account/password", passwordLimit, authed(async (req, res) => {
    const { currentPassword, newPassword } = z.object({
      currentPassword: z.string().max(200),
      newPassword: newPasswordSchema,
    }).parse(req.body);
    await requirePassword(req.user.id, currentPassword);
    await requireStrongPassword(newPassword, [req.user.username, req.user.email.split("@")[0], req.user.displayName]);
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
