import type { RequestHandler } from "express";
import type { RouteStats } from "@shared/schema";
import { log } from "./log";

const SAMPLES = 500;
const REPORT_MS = 5 * 60_000;

interface Entry {
  requests: number;
  errors: number;
  /** The latest response times, overwritten in a circle. */
  times: number[];
}

const routes = new Map<string, Entry>();
let sinceReport = 0;

export function percentile(times: number[], p: number): number {
  if (times.length === 0) return 0;
  const sorted = [...times].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)]);
}

/** Counts by route pattern, such as /api/chat/:friendId, so ids don't create new entries. */
export function record(route: string, status: number, ms: number) {
  let entry = routes.get(route);
  if (!entry) routes.set(route, entry = { requests: 0, errors: 0, times: [] });
  entry.times[entry.requests % SAMPLES] = ms;
  entry.requests += 1;
  if (status >= 500) entry.errors += 1;
  sinceReport += 1;
}

/** Response times since the server started, slowest first. */
export function routeStats(): RouteStats[] {
  return Array.from(routes, ([route, { requests, errors, times }]) => ({
    route, requests, errors, p50: percentile(times, 0.5), p95: percentile(times, 0.95),
  })).sort((a, b) => b.p95 - a.p95);
}

export const requestLog: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.on("finish", () => {
    const ms = performance.now() - start;
    record(req.route ? `${req.method} ${req.baseUrl}${req.route.path}` : "other", res.statusCode, ms);
    log("request", {
      method: req.method,
      // Whoever knows the code of an invitation can use it.
      path: req.originalUrl.split("?")[0].replace(/^(\/api\/invites\/)[^/]+/, "$1:code"),
      status: res.statusCode,
      ms: Math.round(ms),
    });
  });
  next();
};

export function reportMetrics(): () => void {
  const timer = setInterval(() => {
    if (sinceReport === 0) return;
    const all = Array.from(routes.values()).flatMap((entry) => entry.times);
    log("latency", { requests: sinceReport, p50: percentile(all, 0.5), p95: percentile(all, 0.95) });
    sinceReport = 0;
  }, REPORT_MS);
  timer.unref();
  return () => clearInterval(timer);
}
