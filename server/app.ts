import "./env";
import compression from "compression";
import { randomUUID } from "crypto";
import { sql } from "drizzle-orm";
import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import type { Server } from "http";
import { ZodError } from "zod";
import { db } from "./db";
import { env, isProduction } from "./env";
import { HttpError, handle, limiter } from "./http";
import { logError, requestContext } from "./log";
import { requestLog } from "./metrics";
import { registerPageFiles } from "./pages";
import { registerRoutes } from "./routes";

function errorHandler(error: any, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) {
    return res.status(400).json({ error: error.issues[0]?.message ?? "Invalid request" });
  }
  // Body-parser errors (bad JSON, too large) carry their own 4xx status.
  const status: number = error.status ?? error.statusCode ?? 500;
  if (status >= 500) logError("Request failed", error, { method: req.method, path: req.path });
  const message =
    status === 413 ? "That's too large to upload"
    // Messages of an HttpError are written for people, also when a service is down.
    : status < 500 || error instanceof HttpError ? error.message
    : "Something went wrong. Please try again.";
  res.status(status).json({
    error: message,
    // Lets a user's report be matched to the log.
    ...(status >= 500 && { requestId: res.get("X-Request-Id") }),
  });
}

/** The API without the web pages, which index.ts adds. */
export function createApp(): { app: express.Express; server: Server; useErrorHandler: () => void } {
  const app = express();
  // Behind one proxy in production, so that req.ip is the visitor's address.
  if (isProduction) app.set("trust proxy", 1);

  app.use(helmet({
    // Vite's development scripts are inline, so the policy is production only.
    contentSecurityPolicy: isProduction && {
      directives: {
        imgSrc: ["'self'", "data:"],
        connectSrc: ["'self'", "ws:", "wss:"],
        ...(!env.cookieSecure && { upgradeInsecureRequests: null }),
      },
    },
    strictTransportSecurity: env.cookieSecure,
  }));
  app.use(compression());

  app.use((_req, res, next) => {
    const requestId = randomUUID();
    res.set("X-Request-Id", requestId);
    requestContext.run({ requestId }, next);
  });
  app.use("/api", requestLog);

  // Hosts ask this every few seconds. It leaves the database alone, because a
  // serverless one such as Neon only sleeps, and stays free, when nobody asks.
  app.get("/api/health", (_req, res) => { res.json({ status: "ok" }); });
  app.get("/api/health/database", handle(async (_req, res) => {
    await db.execute(sql`select 1`);
    res.json({ status: "ok" });
  }));

  // Generous for people, but stops a script from flooding the server.
  app.use("/api", limiter({ minutes: 1, max: 300, message: "Too many requests. Please wait a minute." }));

  app.use("/api/memories", express.json({ limit: "3mb" }));
  app.use("/api/account/avatar", express.json({ limit: "250kb" }));
  app.use(express.json({ limit: "50kb" }));

  registerPageFiles(app);
  const server = registerRoutes(app);
  return { app, server, useErrorHandler: () => app.use(errorHandler) };
}
