import type { Express } from "express";
import { randomBytes } from "crypto";
import type { InviteView } from "@shared/schema";
import { HttpError, authed, handle, limiter } from "./http";
import { forgetFriendNews, notify } from "./notify";
import { sendTo } from "./realtime";
import { storage } from "./storage";

const INVITE_DAYS = 14;
/** How many links of one person can wait for someone at the same time. */
const OPEN_INVITES = 10;

const GONE = "This invitation was already used, or it is too old. Ask for a new link.";

/** A link that makes two people friends, so nobody has to look for a username. */
export function registerInviteRoutes(app: Express) {
  const createLimit = limiter({ minutes: 60, max: 30, message: "That's a lot of invitations. Please try again later." });
  const guessLimit = limiter({ minutes: 15, max: 30, onlyFailures: true, message: "Too many attempts. Please wait a few minutes." });

  app.post("/api/invites", createLimit, authed(async (req, res) => {
    const code = randomBytes(16).toString("base64url");
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 24 * 60 * 60_000);
    await storage.createInvite({ code, userId: req.user.id, expiresAt }, OPEN_INVITES);
    res.status(201).json({ code, expiresAt });
  }));

  /** Works without an account. Only looking doesn't use up the link, since chat apps open it for a preview. */
  app.get("/api/invites/:code", guessLimit, handle(async (req, res) => {
    const invite = await storage.getInvite(req.params.code);
    if (!invite) throw new HttpError(404, GONE);
    const { from } = invite;
    const view: InviteView = {
      name: from.displayName || from.username,
      avatar: from.avatar?.startsWith("preset:") ? from.avatar : null,
      mine: from.id === req.user?.id,
      friends: Boolean(req.user) && await storage.areFriends(from.id, req.user!.id),
    };
    res.set("Cache-Control", "no-store").json(view);
  }));

  app.post("/api/invites/:code/accept", guessLimit, authed(async (req, res) => {
    const invite = await storage.getInvite(req.params.code);
    if (!invite) throw new HttpError(404, GONE);
    const { from } = invite;
    if (from.id === req.user.id) throw new HttpError(400, "This is your own invitation. Send it to someone you like.");
    if (await storage.areFriends(from.id, req.user.id)) throw new HttpError(400, "You're already friends");
    const friendship = await storage.acceptInvite(req.params.code, req.user.id);
    if (!friendship) throw new HttpError(404, GONE);

    await Promise.all([from.id, req.user.id].map((userId) => storage.logActivity({
      userId, type: "friend_added", description: "Connected with a new friend", data: { friendshipId: friendship.id },
    })));
    await forgetFriendNews(friendship);
    sendTo(from.id, { type: "friends" });
    await notify(from.id, req.user, {
      key: `friend:${req.user.id}`, type: "friend", text: "accepted your invitation 🎉", link: "/friends",
    });
    res.json({ friend: from });
  }));
}
