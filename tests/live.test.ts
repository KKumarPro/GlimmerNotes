import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import type { WebSocket } from "ws";
import { notifications, pets } from "@shared/schema";
import { db } from "../server/db";
import { cleanUp } from "../server/jobs";
import { isPushService, pushed, pushKeys } from "../server/push";
import { storage } from "../server/storage";
import { Browser, befriend, nextEvent, signUp } from "./helpers";

const news = async (who: Browser) => (await who.get("/api/notifications")).data;
const phone = (name: string) => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: "k", auth: "a" } });
const settle = () => new Promise((resolve) => setTimeout(resolve, 60));

test("notifications: messages, invitations and friendships, counted and read page by page", async () => {
  const [a, b, c] = [await signUp("noa"), await signUp("oda"), await signUp("pip")];
  const { data: taken } = await a.browser.post("/api/friends", { username: c.username });
  assert.deepEqual((await news(c.browser)).map((n: any) => n.text), ["wants to be your friend"]);
  await a.browser.send("DELETE", `/api/friends/${taken.id}`);
  assert.deepEqual(await news(c.browser), []);

  await befriend(a, b);
  // The request has been answered, so only the answer is news.
  assert.deepEqual(await news(b.browser), []);
  assert.match((await news(a.browser))[0].text, /accepted your friend request/);

  for (const content of ["one", "two", "three"]) await a.browser.post(`/api/chat/${b.browser.id}`, { content });
  const { data: game } = await a.browser.post("/api/games", { gameType: "tic-tac-toe", opponentId: b.browser.id });
  const [invitation, chat] = await news(b.browser);
  assert.match(invitation.text, /invited you to play Cosmic Tic-Tac-Toe/);
  assert.equal(invitation.link, `/games/${game.id}`);
  assert.deepEqual([chat.count, chat.link, chat.actor.username], [3, `/chat/${a.browser.id}`, a.username]);
  // What was written is only in the chat, where it disappears after a day.
  assert.ok(!JSON.stringify(await news(b.browser)).includes("three"));
  assert.deepEqual(await news(c.browser), []);

  const ws = await a.browser.socket();
  const seen = nextEvent(ws, "seen");
  assert.equal((await b.browser.post("/api/notifications/read", { link: `/chat/${a.browser.id}` })).status, 204);
  assert.equal((await seen).by, b.browser.id);
  assert.ok((await a.browser.get(`/api/chat/${b.browser.id}`)).data.every((m: any) => m.readAt));
  assert.deepEqual((await news(b.browser)).filter((n: any) => !n.readAt).map((n: any) => n.type), ["game"]);

  // After reading, the next message counts from one again.
  await a.browser.post(`/api/chat/${b.browser.id}`, { content: "four" });
  assert.equal((await news(b.browser))[0].count, 1);
  await b.browser.post("/api/notifications/read");
  assert.ok((await news(b.browser)).every((n: any) => n.readAt));

  await db.update(notifications).set({ createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000) }).where(eq(notifications.type, "chat"));
  assert.ok((await news(b.browser)).every((n: any) => n.type !== "chat"));
  await cleanUp();
  assert.equal((await db.select().from(notifications).where(eq(notifications.type, "chat"))).length, 0);
  ws.close();
});

test("games: both see who is there and who is typing, and a waiting player can nudge", async () => {
  const [a, b, c] = [await signUp("quin"), await signUp("rob"), await signUp("sia")];
  await befriend(a, b);
  const { data: game } = await a.browser.post("/api/games", { gameType: "tic-tac-toe", opponentId: b.browser.id });
  assert.deepEqual([game.myTurn, game.theirTurn], [true, false]);
  const [wsA, wsB, wsC] = await Promise.all([a, b, c].map((x) => x.browser.socket()));
  const state = (ws: WebSocket, gameId: string | null, visible = true) => ws.send(JSON.stringify({ type: "state", visible, gameId }));

  const alone = nextEvent(wsA, "presence");
  state(wsA, game.id);
  assert.deepEqual(await alone, { type: "presence", gameId: game.id, here: false });
  const joined = nextEvent(wsA, "presence", (e) => e.here);
  const greeted = nextEvent(wsB, "presence", (e) => e.here);
  state(wsB, game.id);
  await Promise.all([joined, greeted]);

  // Strangers learn nothing about a game, and can't show up in it. Nonsense is ignored.
  let strange = 0;
  wsC.on("message", () => { strange += 1; });
  state(wsC, game.id);
  wsC.send(JSON.stringify({ type: "typing", to: a.browser.id }));
  wsC.send("{broken");
  const typing = nextEvent(wsB, "typing");
  wsA.send(JSON.stringify({ type: "typing", to: b.browser.id }));
  assert.equal((await typing).from, a.browser.id);
  await settle();
  assert.equal(strange, 0);

  // A move is no news for someone who watches it.
  const before = (await news(b.browser)).length;
  const [{ createdAt }] = await news(b.browser);
  assert.equal((await a.browser.post(`/api/games/${game.id}/move`, { move: 0 })).data.theirTurn, true);
  assert.deepEqual([(await news(b.browser)).length, (await news(b.browser))[0].createdAt], [before, createdAt]);

  const nudged = nextEvent(wsB, "notification");
  assert.equal((await b.browser.post(`/api/games/${game.id}/nudge`)).status, 400);
  assert.equal((await c.browser.post(`/api/games/${game.id}/nudge`)).status, 404);
  assert.equal((await a.browser.post(`/api/games/${game.id}/nudge`)).status, 204);
  assert.equal((await nudged).urgent, true);
  assert.equal((await a.browser.post(`/api/games/${game.id}/nudge`)).status, 429);

  const gone = nextEvent(wsA, "presence", (e) => !e.here);
  wsB.close();
  await gone;
  await b.browser.post(`/api/games/${game.id}/move`, { move: 1 });
  state(wsA, null);
  await settle();
  await a.browser.post(`/api/games/${game.id}/move`, { move: 3 });
  assert.match((await news(b.browser))[0].text, /It's your turn in Cosmic Tic-Tac-Toe/);
  wsA.close();
  wsC.close();
});

test("push: only to logged-in devices, and only while nobody is looking at Glimmer", async () => {
  const [a, b] = [await signUp("tom"), await signUp("una")];
  await befriend(a, b);
  const to = (name: string) => pushed.filter(({ endpoint }) => endpoint.endsWith(`/${name}`));
  assert.equal((await pushKeys()).publicKey, (await b.browser.get("/api/push/key")).data.key);
  assert.equal((await new Browser().post("/api/push", phone("x"))).status, 401);
  for (const endpoint of ["http://fcm.googleapis.com/x", "https://evil.example/x", "https://localhost/x", "https://fcm.googleapis.com.evil.example/x", "nonsense"]) {
    assert.equal(isPushService(endpoint), false, endpoint);
    assert.equal((await b.browser.post("/api/push", { ...phone("x"), endpoint })).status, 400);
  }
  assert.ok(isPushService("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  assert.ok(isPushService("https://web.push.apple.com/abc"));

  assert.equal((await b.browser.post("/api/push", phone("una"))).status, 204);
  await a.browser.post(`/api/chat/${b.browser.id}`, { content: "private words" });
  await settle();
  assert.deepEqual(to("una").map(({ title, body, url }) => [title, body, url]), [["tom", "sent you a message", `/chat/${a.browser.id}`]]);
  // More messages right after the first one don't buzz again.
  await a.browser.post(`/api/chat/${b.browser.id}`, { content: "again" });
  await settle();
  assert.equal(to("una").length, 1);

  // A tab in the background still needs a push, one in front doesn't.
  const ws = await b.browser.socket();
  const play = async () => {
    const { data } = await a.browser.post("/api/games", { gameType: "nova-flip", opponentId: b.browser.id });
    await settle();
    return data;
  };
  await play();
  assert.equal(to("una").length, 2);
  ws.send(JSON.stringify({ type: "state", visible: true, gameId: null }));
  await settle();
  await play();
  assert.equal(to("una").length, 2);
  ws.close();
  await settle();

  await b.browser.post("/api/logout");
  await play();
  assert.equal(to("una").length, 2);
  await cleanUp();
  assert.deepEqual(await storage.getPushSubscriptions(b.browser.id), []);
});

test("an egg that is ready tells both carers once", async () => {
  const [a, b] = [await signUp("vera"), await signUp("wim")];
  await befriend(a, b);
  await a.browser.post("/api/pet/co-care", { friendId: b.browser.id });
  await db.update(pets).set({ hatchesAt: new Date(Date.now() - 1000) }).where(eq(pets.userId, a.browser.id));
  await cleanUp();
  await cleanUp();
  for (const { browser } of [a, b]) {
    const ready = (await news(browser)).filter((n: any) => /ready to hatch/.test(n.text));
    assert.deepEqual(ready.map((n: any) => n.count), [1]);
  }
});
