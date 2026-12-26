import { env } from "../server/env";

/**
 * Connects to the same database as the app. The built-in one must not be
 * opened by two programs at once, so the app has to be stopped for it.
 */
export async function openDatabase() {
  if (!env.databaseUrl && process.env.NODE_ENV !== "test") {
    const running = await fetch(`http://localhost:${env.port}/api/health`, { signal: AbortSignal.timeout(2000) })
      .then(() => true, () => false);
    if (running) throw new Error("Please stop the app first (Ctrl+C where it is running), then try again.");
  }
  const { db, closeDatabase } = await import("../server/db");
  const where = env.databaseUrl ? `the database on ${new URL(env.databaseUrl).hostname}` : "the built-in database";
  return { db, closeDatabase, where };
}

export async function run(main: () => Promise<void>) {
  try {
    await main();
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
