import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";
import { asc } from "drizzle-orm";
import { avatars, chatMessages, dailyStats, friends, games, memories, pets, users } from "@shared/schema";
import { closeDatabase, db } from "../server/db";
import { storage } from "../server/storage";
import { restoreBackup, writeBackup } from "../script/backup-file";

const folder = mkdtempSync(path.join(tmpdir(), "glimmer-test-"));
const file = path.join(folder, "backup.gz");
after(async () => {
  rmSync(folder, { recursive: true });
  await closeDatabase();
});

const everything = async () => ({
  users: await db.select().from(users).orderBy(asc(users.id)),
  pets: await db.select().from(pets).orderBy(asc(pets.id)),
  friends: await db.select().from(friends),
  memories: await db.select().from(memories).orderBy(asc(memories.id)),
  messages: await db.select().from(chatMessages),
  games: await db.select().from(games),
  avatars: await db.select().from(avatars),
  days: await db.select().from(dailyStats).orderBy(asc(dailyStats.day)),
});

const emptyDatabase = async () => {
  for (const user of await db.select().from(users)) await storage.deleteUser(user.id);
};

test("backup: everything comes back exactly, and only into an empty database", async () => {
  const [a, b] = await Promise.all(["ann", "bob"].map((name) => storage.createUser({
    username: name, email: `${name}@example.com`, password: "hash", displayName: "Zoë ✨",
  })));
  await storage.createFriendRequest(a.id, b.id);
  await storage.createChatMessage(a.id, b.id, "two\nlines");
  await storage.createGame({ gameType: "tic-tac-toe", player1Id: a.id, player2Id: b.id, gameState: { board: [null, "X"] } });
  // More rows than one batch.
  for (let i = 0; i < 205; i++) {
    await storage.createMemory({ userId: a.id, title: `m${i}`, content: "x", type: "text", starPosition: { x: i, y: 0.5, z: -1 } });
  }
  await storage.setAvatar(a.id, "photo:1", { type: "image/webp", data: "UklGRg==" });
  await db.insert(dailyStats).values(Array.from({ length: 130 }, (_, i) => ({
    userId: a.id, day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), messages: i,
  })));
  const original = await everything();
  const counts = await writeBackup(db, file);
  assert.equal(counts.memories, 205);
  assert.equal(counts.users, 2);

  await assert.rejects(restoreBackup(db, file), /already has users/);
  await emptyDatabase();
  assert.equal((await everything()).memories.length, 0);
  await restoreBackup(db, file);
  assert.deepEqual(await everything(), original);
});

test("backup: a damaged file changes nothing", async () => {
  await emptyDatabase();
  const damaged = path.join(folder, "damaged.gz");

  writeFileSync(damaged, readFileSync(file).subarray(0, 1500));
  await assert.rejects(restoreBackup(db, damaged), /unexpected end of file/);
  const lines = gunzipSync(readFileSync(file)).toString().trimEnd().split("\n");
  lines.splice(5, 1);
  writeFileSync(damaged, gzipSync(lines.join("\n")));
  await assert.rejects(restoreBackup(db, damaged), /incomplete or damaged/);
  writeFileSync(damaged, gzipSync('{"hello":1}'));
  await assert.rejects(restoreBackup(db, damaged), /not a Glimmer backup/);
  assert.equal((await db.select().from(users)).length, 0);
});
