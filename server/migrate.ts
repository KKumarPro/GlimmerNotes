import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import type pg from "pg";

const LOCK_ID = 727_001;

/**
 * Brings the tables up to date when the server starts. The migrations skip
 * what already exists, so this also works on databases made by an older version.
 */
export async function migratePostgres(pool: pg.Pool) {
  const client = await pool.connect();
  try {
    // Two servers starting at the same moment take turns.
    await client.query("select pg_advisory_lock($1)", [LOCK_ID]);
    await migrate(drizzle(client), { migrationsFolder: "migrations" });
  } finally {
    // Closing the connection also gives up the lock.
    client.release(true);
  }
}
