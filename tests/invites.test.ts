import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "drizzle-orm";
import { invites } from "@shared/schema";
import { db } from "../server/db";
import { withPageInfo } from "../server/pages";
import { storage } from "../server/storage";
import { base, befriend, Browser, nextEvent, signUp } from "./helpers";

const newInvite = async (from: Awaited<ReturnType<typeof signUp>>) => {
  const res = await from.browser.post("/api/invites");
  assert.equal(res.status, 201, res.text);
  return res.data.code as string;
};

test("invitation: a visitor sees who sent it, and nothing private", async () => {
  const ana = await signUp("ana");
  const code = await newInvite(ana);
  assert.match(code, /^[\w-]{22}$/);
  const seen = await new Browser().get(`/api/invites/${code}`);
  assert.deepEqual(seen.data, { name: "ana", avatar: null, mine: false, friends: false });
  assert.equal(seen.headers.get("cache-control"), "no-store");
  assert.equal((await new Browser().post(`/api/invites/${code}/accept`)).status, 401);
  assert.equal((await new Browser().post("/api/invites")).status, 401);
});

test("invitation: makes two friends at once, tells the sender, and works once", async () => {
  const [ana, ben, cleo] = [await signUp("ana"), await signUp("ben"), await signUp("cleo")];
  const code = await newInvite(ana);
  const socket = await ana.browser.socket();
  const news = nextEvent(socket, "notification");
  const accepted = await ben.browser.post(`/api/invites/${code}/accept`);
  assert.equal(accepted.status, 200, accepted.text);
  assert.equal(accepted.data.friend.id, ana.browser.id);
  assert.equal("email" in accepted.data.friend, false);
  const { notification } = await news;
  assert.equal(notification.actor.id, ben.browser.id);
  assert.match(notification.text, /accepted your invitation/);
  socket.close();

  for (const { browser } of [ana, ben]) {
    const { data } = await browser.get("/api/friends");
    assert.deepEqual(data.map((f: any) => f.status), ["accepted"]);
    assert.equal((await browser.get("/api/user")).data.friendsCount, 1);
  }
  assert.equal((await cleo.browser.post(`/api/invites/${code}/accept`)).status, 404);
  assert.equal((await cleo.browser.get(`/api/invites/${code}`)).status, 404);
});

test("invitation: two people at the same moment, only one becomes a friend", async () => {
  const [ana, ben, cleo] = [await signUp("ana"), await signUp("ben"), await signUp("cleo")];
  const code = await newInvite(ana);
  const answers = await Promise.all([ben, cleo].map(({ browser }) => browser.post(`/api/invites/${code}/accept`)));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 404]);
  assert.equal(await storage.countFriends(ana.browser.id), 1);
});

test("invitation: not for oneself or a friend, and those don't use it up", async () => {
  const [ana, ben, cleo] = [await signUp("ana"), await signUp("ben"), await signUp("cleo")];
  await befriend(ana, ben);
  const code = await newInvite(ana);
  assert.equal((await ana.browser.get(`/api/invites/${code}`)).data.mine, true);
  assert.equal((await ben.browser.get(`/api/invites/${code}`)).data.friends, true);
  assert.equal((await ana.browser.post(`/api/invites/${code}/accept`)).status, 400);
  assert.equal((await ben.browser.post(`/api/invites/${code}/accept`)).status, 400);
  assert.equal((await cleo.browser.post(`/api/invites/${code}/accept`)).status, 200);
});

test("invitation: answers an open friend request", async () => {
  const [ana, ben] = [await signUp("ana"), await signUp("ben")];
  await ben.browser.post("/api/friends", { username: ana.username });
  const code = await newInvite(ana);
  assert.equal((await ben.browser.post(`/api/invites/${code}/accept`)).status, 200);
  const friends = (await ana.browser.get("/api/friends")).data;
  assert.deepEqual(friends.map((f: any) => f.status), ["accepted"]);
  const news = (await ana.browser.get("/api/notifications")).data;
  assert.deepEqual(news.map((n: any) => n.text), ["accepted your invitation 🎉"]);
});

test("invitation: ends after 14 days, only the newest ten wait, and goes with its account", async () => {
  const ana = await signUp("ana");
  const mine = () => db.select().from(invites).where(eq(invites.userId, ana.browser.id));
  const old = await newInvite(ana);
  await db.update(invites).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invites.code, old));
  assert.equal((await new Browser().get(`/api/invites/${old}`)).status, 404);
  assert.equal((await (await signUp("ben")).browser.post(`/api/invites/${old}/accept`)).status, 404);
  await storage.deleteOldInvites();
  assert.equal((await mine()).length, 0);

  const codes: string[] = [];
  for (let i = 0; i < 12; i++) codes.push(await newInvite(ana));
  assert.equal((await mine()).length, 10);
  assert.equal((await new Browser().get(`/api/invites/${codes[11]}`)).status, 200);
  await storage.deleteUser(ana.browser.id);
  assert.equal((await mine()).length, 0);
});

test("pages: titles and previews for visitors, and private pages stay out of search results", async () => {
  const html = "<head><title>Glimmer</title></head>";
  const tryPage = withPageInfo(html, "/try");
  assert.match(tryPage, /<title>Try Glimmer without an account<\/title>/);
  assert.match(tryPage, /<link rel="canonical" href="http[^"]+\/try" \/>/);
  assert.match(tryPage, /og:image" content="http[^"]+\/preview\.jpg"/);
  const invite = withPageInfo(html, "/invite/SECRETCODE");
  assert.match(invite, /invited to Glimmer/);
  assert.match(invite, /noindex/);
  assert.doesNotMatch(invite, /SECRETCODE/);
  assert.match(withPageInfo(html, "/chat"), /noindex/);
  assert.throws(() => withPageInfo("<head></head>", "/"));

  const robots = await fetch(`${base}/robots.txt`);
  assert.match(robots.headers.get("content-type")!, /text\/plain/);
  assert.match(await robots.text(), /Disallow: \/api\/\n\nSitemap: http\S+\/sitemap\.xml/);
  const sitemap = await fetch(`${base}/sitemap.xml`);
  assert.match(sitemap.headers.get("content-type")!, /xml/);
  assert.match(await sitemap.text(), /<loc>http[^<]+\/try<\/loc>/);
});
