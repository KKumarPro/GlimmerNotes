import type { NextFunction, Request, RequestHandler, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { PublicUser } from "@shared/schema";

/** An error whose message is safe and useful to show to the user. */
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export type AuthedRequest = Request & { user: PublicUser };

/** Passes a rejected promise to Express's error handler, which Express 4 doesn't do itself. */
export const handle =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** Like `handle`, for routes that need a signed-in user. */
export const authed = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>): RequestHandler =>
  handle(async (req, res) => {
    if (!req.isAuthenticated()) throw new HttpError(401, "Please log in to continue");
    await fn(req as AuthedRequest, res);
  });

/** For routes that need the admin role. Others get the same answer as for an unknown address. */
export const admin = (fn: (req: AuthedRequest, res: Response) => Promise<unknown>): RequestHandler =>
  authed(async (req, res) => {
    if (req.user.role !== "admin") throw new HttpError(404, "Not found");
    await fn(req, res);
  });

export function limiter(options: { minutes: number; max: number; message: string; onlyFailures?: boolean; onlySuccesses?: boolean; key?: (req: Request) => string }) {
  return rateLimit({
    windowMs: options.minutes * 60 * 1000,
    limit: options.max,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: options.onlyFailures ?? false,
    skipFailedRequests: options.onlySuccesses ?? false,
    keyGenerator: options.key ?? ((req) => req.user?.id ?? ipKeyGenerator(req.ip ?? "")),
    message: { error: options.message },
  });
}
