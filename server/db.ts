import { env } from "./env";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "@shared/schema";
import { log, logError } from "./log";
import { migratePostgres } from "./migrate";

type Database = NodePgDatabase<typeof schema>;

interface Connection {
  db: Database;
  /** The part of pg.Pool that the session store needs. */
  pool: pg.Pool;
  close: () => Promise<void>;
}

async function connectPostgres(url: string): Promise<Connection> {
  const pool = new pg.Pool({
    connectionString: url,
    connectionTimeoutMillis: 10_000,
    // Connecting takes a while, so keep connections for a bit, but close them
    // before Neon goes to sleep after 5 minutes.
    idleTimeoutMillis: 4 * 60_000,
    keepAlive: true,
    statement_timeout: 15_000,
  });
  // Without a listener, a dropped idle connection would crash the process.
  pool.on("error", (error) => logError("Idle database connection failed", error));
  await migratePostgres(pool);
  return { db: drizzle(pool, { schema }), pool, close: () => pool.end() };
}

/**
 * Local development without PostgreSQL installed: PGlite is PostgreSQL running
 * inside Node, with its data in .data/pglite (or in memory for the tests).
 */
async function connectEmbedded(): Promise<Connection> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  const fs = await import("fs");

  const inMemory = process.env.NODE_ENV === "test";
  if (!inMemory) fs.mkdirSync(".data", { recursive: true });
  const client = new PGlite(inMemory ? "memory://" : ".data/pglite");
  const embedded = drizzlePglite(client, { schema });
  await migrate(embedded, { migrationsFolder: "migrations" });
  if (!inMemory) log("Using the built-in development database in .data/pglite");

  return {
    db: embedded as unknown as Database,
    pool: client as unknown as pg.Pool,
    close: () => client.close(),
  };
}

async function connect(): Promise<Connection> {
  if (env.databaseUrl) return connectPostgres(env.databaseUrl);
  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL must be set in production.");
  }
  return connectEmbedded();
}

export const { db, pool, close: closeDatabase } = await connect();
