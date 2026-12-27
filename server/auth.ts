import type { Express, RequestHandler } from "express";
import connectPgSimple from "connect-pg-simple";
import session from "express-session";
import passport from "passport";
import { Strategy as LocalStrategy } from "passport-local";
import { z } from "zod";
import { passwordProblem } from "@shared/passwords";
import type { PublicUser, User as DbUser } from "@shared/schema";
import { dayOf, isTimezone, visibleStreak } from "@shared/streaks";
import { pool } from "./db";
import { env } from "./env";
import { checkEmailAddress, normalEmail } from "./email-address";
import { newCodeId, resendCode, sendCode, useCode } from "./email-codes";
import { HttpError, handle, limiter } from "./http";
import { isLeaked } from "./leaked-passwords";
import { logError } from "./log";
import { canSendMail } from "./mail";
import { hashPassword, isLegacyHash, verifyPassword } from "./passwords";
import { closeSessionSockets, closeUserSockets } from "./realtime";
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

export const newPasswordSchema = z.string().max(200, "Password must be at most 200 characters");

/** `about` is what others know about the person: their name, username and email address. */
export async function requireStrongPassword(password: string, about: (string | null)[]) {
  const problem = passwordProblem(password, about.filter((text) => text !== null));
  if (problem) throw new HttpError(400, problem);
  if (await isLeaked(password)) {
    throw new HttpError(400, "This password is known from data leaks at other websites, so attackers try it first. Please choose another one.");
  }
}

export const emailSchema = z.string().trim().max(254).email("Please enter a valid email address").transform(normalEmail);
export const codeSchema = z.object({
  id: z.string().max(64),
  code: z.string().trim().regex(/^\d{6}$/, "The code has 6 numbers"),
});

export const displayNameSchema = z.string().trim()
  .min(1, "Display name is required")
  .max(50, "Display name must be at most 50 characters");

const registerSchema = z.object({
  username: z.string().trim()
    .min(3, "Username must be at least 3 characters")
    .max(30, "Username must be at most 30 characters")
    // Also keeps usernames apart from email addresses, since people can log in with either.
    .regex(/^[\p{L}\p{N}._-]+$/u, "Usernames can only have letters, numbers, dots, dashes and _"),
  email: emailSchema,
  password: newPasswordSchema,
  displayName: displayNameSchema,
});

/** Nobody may fill someone's inbox, or use up the emails that can be sent per day. */
export const mailLimits = [
  limiter({ minutes: 60, max: 12, onlySuccesses: true, message: "That's a lot of emails. Please try again in an hour." }),
  limiter({
    minutes: 60, max: 5, onlySuccesses: true, message: "We've just sent several emails to this address. Please check your spam folder, or try again in an hour.",
    key: (req) => `${req.body?.email ? normalEmail(String(req.body.email)) : req.body?.id}`,
  }),
];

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
      const name = username.trim();
      const user = await storage.getUserByUsername(name)
        ?? (name.includes("@") ? await storage.getUserByEmail(name) : undefined);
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

  /** Every step has a limit of its own, so trouble with signing up doesn't block logging in. */
  const attemptLimit = () => limiter({
    minutes: 15,
    max: 20,
    onlyFailures: true,
    message: "Too many attempts. Please wait a few minutes and try again.",
  });

  const requireFree = async (username: string, email: string) => {
    if (await storage.getUserByUsername(username)) throw new HttpError(400, "Username already exists");
    if (await storage.getUserByEmail(email)) {
      throw new HttpError(400, "This email already has an account. Log in, or use \"Forgot password?\".");
    }
  };

  /** Nothing is created yet: the account waits until the code from the email is entered. */
  app.post("/api/register", attemptLimit(), mailLimits, handle(async (req, res, next) => {
    const { username, email, password, displayName } = registerSchema.parse(req.body);
    await requireStrongPassword(password, [username, email.split("@")[0], displayName]);
    await checkEmailAddress(email);
    await requireFree(username, email);
    const passwordHash = await hashPassword(password);
    if (!canSendMail()) {
      const user = toPublicUser(await storage.createUser({ username, email, displayName, password: passwordHash }));
      req.login(user, (error) => (error ? next(error) : res.status(201).json(user)));
      return;
    }
    res.status(202).json({ id: await sendCode({ purpose: "signup", email, data: { username, displayName, passwordHash } }), email });
  }));

  app.post("/api/register/resend", mailLimits, handle(async (req, res) => {
    const { id } = z.object({ id: z.string().max(64) }).parse(req.body);
    await resendCode(id, "signup");
    res.json({ ok: true });
  }));

  app.post("/api/register/verify", attemptLimit(), handle(async (req, res, next) => {
    const { id, code } = codeSchema.parse(req.body);
    const { email, data } = await useCode(id, "signup", code);
    const { username, displayName, passwordHash } = data!;
    await requireFree(username!, email);
    const user = toPublicUser(await storage.createUser(
      { username: username!, email, displayName: displayName!, password: passwordHash! }, new Date()));
    req.login(user, (error) => (error ? next(error) : res.status(201).json(user)));
  }));

  /** Always gives the same answer, so nobody can find out who has an account here. */
  app.post("/api/password/forgot", attemptLimit(), mailLimits, handle(async (req, res) => {
    const { email } = z.object({ email: emailSchema }).parse(req.body);
    if (!canSendMail()) {
      throw new HttpError(503, "Resetting a password by email isn't possible right now. Please write to us on the Contact page.");
    }
    const id = newCodeId();
    res.json({ id, email });
    const user = await storage.getUserByEmail(email);
    if (!user) return;
    await sendCode({ purpose: "reset", email, data: { userId: user.id, username: user.username } }, id)
      .catch((error) => logError("Could not send a password reset", error));
  }));

  /** Sets the new password and logs out every device, in case someone else was logged in. */
  app.post("/api/password/reset", attemptLimit(), handle(async (req, res, next) => {
    const { id, code } = codeSchema.parse(req.body);
    const { password } = z.object({ password: newPasswordSchema }).parse(req.body);
    // The password comes first, so that a weak one doesn't use up the code.
    await requireStrongPassword(password, []);
    const { email, data } = await useCode(id, "reset", code);
    const found = await storage.getUser(data!.userId!);
    if (!found || normalEmail(found.email) !== email) throw new HttpError(400, "Please start again.");
    await storage.setPassword(found.id, await hashPassword(password));
    await storage.deleteSessions(found.id);
    closeUserSockets(found.id);
    // Whoever has the code can read the mail of this address.
    const user = toPublicUser(await storage.setVerifiedEmail(found.id, found.email));
    req.login(user, (error) => (error ? next(error) : res.json(user)));
  }));

  app.post("/api/login", attemptLimit(), (req, res, next) => {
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
