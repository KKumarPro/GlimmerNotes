import type { RequestHandler } from "express";
import { HttpError, handle } from "./http";
import { logError } from "./log";
import { storage } from "./storage";

/**
 * Lets the browser safely repeat a POST whose answer got lost: a request with
 * an Idempotency-Key that was already handled gets the first answer again
 * instead of, say, sending a chat message twice.
 */
export const idempotent: RequestHandler = handle(async (req, res, next) => {
  const key = req.get("Idempotency-Key");
  const userId = req.user?.id;
  if (req.method !== "POST" || !key || !userId) return next();
  if (!/^[\w-]{16,64}$/.test(key)) throw new HttpError(400, "Invalid Idempotency-Key");

  if (!(await storage.claimRequest(userId, key))) {
    const previous = await storage.getRequest(userId, key);
    if (!previous?.status) throw new HttpError(409, "Still working on that. Please try again in a moment.");
    res.set("Idempotency-Replayed", "true").status(previous.status).json(previous.response);
    return;
  }

  let answered = false;
  const sendJson = res.json.bind(res);
  res.json = (body) => {
    answered = true;
    // Server errors and rate limits may go away, so those can be tried again.
    const temporary = res.statusCode >= 500 || res.statusCode === 429;
    const saved = temporary
      ? storage.releaseRequest(userId, key)
      : storage.finishRequest(userId, key, res.statusCode, body);
    saved
      .catch((error) => logError("Could not save the answer for a repeated request", error))
      .finally(() => sendJson(body));
    return res;
  };
  // Answers without JSON are not kept.
  res.on("finish", () => {
    if (!answered) storage.releaseRequest(userId, key).catch((error) => logError("Could not release a request", error));
  });
  next();
});
