import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before } from "node:test";
import { eq } from "drizzle-orm";
import { WebSocket } from "ws";
import { pets } from "@shared/schema";
import { createApp } from "../server/app";
import { closeDatabase, db } from "../server/db";
import { mailServers } from "../server/email-address";
import { hashPassword } from "../server/passwords";
import { closeAllSockets } from "../server/realtime";
import { storage } from "../server/storage";

// Importing this file starts the app on a free port, with a database in memory.

const { server, useErrorHandler } = createApp();
useErrorHandler();
export let base = "";
export const PASSWORD = "Blue-Teapot-58";

/** Mail servers as the tests see them, without asking the internet. */
const nothing = (code: string) => Object.assign(new Error(code), { code });
mailServers.find = async (domain) => {
  if (domain === "example.com") return ["mail.example.com"];
  if (domain === "sneaky.example") return ["mx1.mailinator.com."];
  if (domain === "null.example") return [""];
  if (domain === "slow.example") throw nothing("ETIMEOUT");
  throw nothing("ENOTFOUND");
};

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(async () => {
  closeAllSockets();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
});

/** A browser: keeps its cookie between requests. */
export class Browser {
  cookie = "";
  id = "";

  async send(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", Cookie: this.cookie, ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const cookie = res.headers.get("set-cookie");
    if (cookie) this.cookie = cookie.split(";")[0];
    const text = await res.text();
    let data: any = text;
    try { data = JSON.parse(text); } catch { /* plain text */ }
    return { status: res.status, data, text, cookie, headers: res.headers };
  }

  get = (path: string) => this.send("GET", path);
  post = (path: string, body: unknown = {}) => this.send("POST", path, body);

  socket(origin = base) {
    const ws = new WebSocket(`${base.replace("http", "ws")}/ws`, { headers: { Cookie: this.cookie, Origin: origin } });
    return new Promise<WebSocket>((resolve, reject) => {
      ws.once("open", () => resolve(ws));
      ws.once("error", reject);
    });
  }
}

let counter = 0;
let passwordHash: Promise<string> | undefined;

/** A user who is already confirmed. The whole way through the email has tests of its own. */
export async function signUp(prefix: string) {
  const browser = new Browser();
  const username = `${prefix}${++counter}`;
  passwordHash ??= hashPassword(PASSWORD);
  await storage.createUser(
    { username, email: `${username}@example.com`, password: await passwordHash, displayName: prefix }, new Date());
  const res = await browser.post("/api/login", { username, password: PASSWORD });
  assert.equal(res.status, 200, res.text);
  browser.id = res.data.id;
  return { browser, username, res };
}

export async function befriend(a: Awaited<ReturnType<typeof signUp>>, b: Awaited<ReturnType<typeof signUp>>) {
  const request = await a.browser.post("/api/friends", { username: b.username });
  assert.equal(request.status, 201, request.text);
  const accepted = await b.browser.send("PATCH", `/api/friends/${request.data.id}`, { status: "accepted" });
  assert.equal(accepted.status, 200, accepted.text);
  return request.data.id as string;
}

/** New users have an egg. This one is ready at once. */
export async function hatch(browser: Browser, name = "Nova") {
  await db.update(pets).set({ hatchesAt: new Date(Date.now() - 1000) }).where(eq(pets.userId, browser.id));
  const res = await browser.post("/api/pet/hatch", { name });
  assert.equal(res.status, 200, res.text);
  return res.data;
}

export const nextEvent = (ws: WebSocket, type: string, test: (event: any) => boolean = () => true) => new Promise<any>((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`No "${type}" event`)), 3000);
  ws.on("message", (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type === type && test(event)) { clearTimeout(timer); resolve(event); }
  });
});
