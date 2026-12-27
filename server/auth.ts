import type { Express, RequestHandler } from "express";
import connectPgSimple from "connect-pg-simple";
import session from "express-session";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { z } from "zod";
import type { PublicUser, User as DbUser } from "@shared/schema";
import { dayOf, isTimezone, visibleStreak } from "@shared/streaks";
import { pool } from "./db";
import { env } from "./env";
import { HttpError, handle, limiter } from "./http";
import { logError } from "./log";
import { hashPassword, isLegacyHash, verifyPassword } from "./passwords";
import { closeSessionSockets } from "./realtime";
import { storage } from "./storage";

declare global {
  namespace Express {
    interface User extends PublicUser {}
  }
}

export function toPublicUser({ password, ...user }: DbUser): PublicUser {
  return {
    ...user,
    currentStreak: visibleStreak(user.currentStreak ?? 0, user.lastActive, new Date(), user.timezone),
  };
}

export const newPasswordSchema = z.string()
  .min(8, "Password must be at least 8 characters")
  .max(200, "Password must be at most 200 characters");

export const displayNameSchema = z.string().trim()
  .min(1, "Display name is required")
  .max(50, "Display name must be at most 50 characters");

const registerSchema = z.object({
  username: z.string().trim()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be at most 30 characters"),
  email: z.string().trim().max(254).email("Invalid email address"),
  password: newPasswordSchema,
  displayName: displayNameSchema,
});

/** Adds login to the app. Returns the session middleware, which the WebSocket server reuses. */
export function setupAuth(app: Express): RequestHandler {
  const PgSession = connectPgSimple(session);
  const sessionMiddleware = session({
    secret: env.sessionSecret,
    resave: false,
    saveUninitialized: false,
    store: new PgSession({
      pool,
      // cleanUp in jobs.ts deletes expired sessions.
      pruneSessionInterval: false,
      errorLog: (...args: unknown[]) => logError("Session store error", args.join(" ")),
    }),
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: env.cookieSecure,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  });

  app.use(sessionMiddleware);
  app.use(passport.initialize());
  app.use(passport.session());

  // Whoever uses the app is online today. This runs on every request, but only
  // the first one of a day has something to write.
  app.use("/api", handle(async (req, _res, next) => {
    if (req.user) {
      const sent = req.get("X-Timezone");
      const timezone = sent && sent.length < 64 && isTimezone(sent) ? sent : req.user.timezone;
      const { lastActive, currentStreak } = req.user;
      const counted = currentStreak && lastActive && timezone === req.user.timezone
        && dayOf(lastActive, timezone) === dayOf(new Date(), timezone);
      const updated = counted ? undefined : await storage.markOnline(req.user.id, timezone);
      if (updated) Object.assign(req.user, toPublicUser(updated));
    }
    next();
  }));

  passport.use(new LocalStrategy(async (username, password, done) => {
    try {
      const user = await storage.getUserByUsername(username.trim());
      if (!user || !(await verifyPassword(password, user.password))) return done(null, false);
      if (isLegacyHash(user.password)) {
        await storage.setPassword(user.id, await hashPassword(password));
      }
      done(null, toPublicUser(user));
    } catch (error) {
      done(error);
    }
  }));

  passport.serializeUser((user, done) => done(null, user.id));
  passport.deserializeUser(async (id: string, done) => {
    try {
      const user = await storage.getUser(id);
      done(null, user ? toPublicUser(user) : false);
    } catch (error) {
      done(error);
    }
  });

  const attemptLimit = limiter({
    minutes: 15,
    max: 20,
    onlyFailures: true,
    message: "Too many attempts. Please wait a few minutes and try again.",
  });

  app.post("/api/register", attemptLimit, handle(async (req, res, next) => {
    const values = registerSchema.parse(req.body);
    if (await storage.getUserByUsername(values.username)) {
      throw new HttpError(400, "Username already exists");
    }
    if (await storage.getUserByEmail(values.email)) {
      throw new HttpError(400, "Email already exists");
    }
    const user = toPublicUser(await storage.createUser({
      ...values,
      password: await hashPassword(values.password),
    }));
    req.login(user, (error) => (error ? next(error) : res.status(201).json(user)));
  }));

  app.post("/api/login", attemptLimit, (req, res, next) => {
    passport.authenticate("local", (error: unknown, user: PublicUser | false) => {
      if (error) return next(error);
      if (!user) return next(new HttpError(401, "Incorrect username or password"));
      req.login(user, (loginError) => (loginError ? next(loginError) : res.json(user)));
    })(req, res, next);
  });

  app.post("/api/logout", (req, res, next) => {
    const { sessionID } = req;
    req.logout((error) => {
      if (error) return next(error);
      closeSessionSockets(sessionID);
      res.sendStatus(200);
    });
  });

  app.get("/api/user", (req, res) => {
    if (!req.isAuthenticated()) return res.status(401).json({ error: "Not logged in" });
    res.json(req.user);
  });

  return sessionMiddleware;
}
