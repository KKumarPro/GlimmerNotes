import { count, getTableColumns, sql } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { createReadStream, createWriteStream } from "fs";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { createGunzip, createGzip } from "zlib";
import {
  activities, avatars, chatMessages, contactMessages, dailyStats, friends, games, memories, pets, users,
} from "../shared/schema";
import type { db as Database } from "../server/db";

// A backup is a gzip file with one JSON value per line: a header, then
// [table, row] pairs, then the number of rows, which proves it is complete.
// Login sessions are left out, so people log in again after a restore.

// Users come first because every other table points to them.
const TABLES = { users, avatars, dailyStats, memories, friends, pets, chatMessages, games, activities, contactMessages };
type TableName = keyof typeof TABLES;
const NAMES = Object.keys(TABLES) as TableName[];
/** What makes a row unique, where that isn't its id. */
const KEYS: Partial<Record<TableName, string[]>> = { avatars: ["userId"], dailyStats: ["userId", "day"] };

const FORMAT = "glimmer-backup-1";
const BATCH = 100;

type Counts = Record<string, number>;

export async function writeBackup(db: typeof Database, file: string): Promise<Counts> {
  const counts: Counts = {};
  // One transaction, so that all tables are from the same moment.
  await db.transaction(async (tx) => {
    async function* lines() {
      yield JSON.stringify({ format: FORMAT, createdAt: new Date() }) + "\n";
      for (const name of NAMES) {
        const table = TABLES[name] as PgTable;
        const keys = KEYS[name] ?? ["id"];
        const columns = keys.map((key) => (getTableColumns(table) as Record<string, PgColumn>)[key]);
        counts[name] = 0;
        let last: string[] | undefined;
        while (true) {
          const rows = await tx.select().from(table)
            .where(last && sql`(${sql.join(columns, sql`, `)}) > (${sql.join(last.map((value) => sql`${value}`), sql`, `)})`)
            .orderBy(...columns).limit(BATCH);
          for (const row of rows) yield JSON.stringify([name, row]) + "\n";
          counts[name] += rows.length;
          if (rows.length < BATCH) break;
          last = keys.map((key) => rows[rows.length - 1][key] as string);
        }
      }
      yield JSON.stringify({ counts }) + "\n";
    }
    await pipeline(Readable.from(lines()), createGzip(), createWriteStream(file, { mode: 0o600 }));
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
  return counts;
}

/** Yields the lines of a gzip file, and throws if the file is damaged or cut off. */
async function* readLines(file: string) {
  const source = createReadStream(file);
  const unzipped = createGunzip();
  source.on("error", (error) => unzipped.destroy(error));
  source.pipe(unzipped).setEncoding("utf8");
  let rest = "";
  for await (const chunk of unzipped) {
    const lines = (rest + chunk).split("\n");
    rest = lines.pop()!;
    yield* lines;
  }
  if (rest) yield rest;
}

/** Reads a backup, checks that it is complete, and hands over its rows in batches. */
export async function readBackup(
  file: string, onRows: (name: TableName, rows: Record<string, unknown>[]) => Promise<unknown>,
): Promise<Counts> {
  const counts: Counts = Object.fromEntries(NAMES.map((name) => [name, 0]));
  let expected: Counts | undefined;
  let first = true;
  let current: TableName = NAMES[0];
  let batch: Record<string, unknown>[] = [];
  const flush = async () => {
    if (batch.length > 0) await onRows(current, batch);
    batch = [];
  };

  for await (const line of readLines(file)) {
    const value = JSON.parse(line);
    if (first) {
      if (value.format !== FORMAT) throw new Error("This is not a Glimmer backup.");
      first = false;
    } else if (Array.isArray(value)) {
      const [name, row] = value as [TableName, Record<string, unknown>];
      if (!TABLES[name]) throw new Error(`Unknown table in the backup: ${name}`);
      if (name !== current || batch.length >= BATCH) await flush();
      current = name;
      for (const [key, column] of Object.entries(getTableColumns(TABLES[name]))) {
        if (column.dataType === "date" && row[key]) row[key] = new Date(row[key] as string);
      }
      batch.push(row);
      counts[name] += 1;
    } else {
      expected = value.counts;
    }
  }
  await flush();
  if (!expected || NAMES.some((name) => (expected![name] ?? 0) !== counts[name])) {
    throw new Error("The backup is incomplete or damaged.");
  }
  return counts;
}

/** Restores into an empty database only, all or nothing. */
export async function restoreBackup(db: typeof Database, file: string): Promise<Counts> {
  return db.transaction(async (tx) => {
    const [existing] = await tx.select({ n: count() }).from(users);
    if (existing.n > 0) {
      throw new Error("This database already has users in it. Restore into a new, empty database instead.");
    }
    return readBackup(file, (name, rows) => tx.insert(TABLES[name] as PgTable).values(rows as any));
  });
}
