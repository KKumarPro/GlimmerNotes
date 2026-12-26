import { eq } from "drizzle-orm";
import { users } from "../shared/schema";
import { openDatabase, run } from "./open-database";

// npm run make-admin <username> [remove]
await run(async () => {
  const [, , username, action] = process.argv;
  if (!username || (action && action !== "remove")) throw new Error("Usage: npm run make-admin <username> [remove]");
  const { db, closeDatabase, where } = await openDatabase();
  const role = action === "remove" ? "user" : "admin";
  const changed = await db.update(users).set({ role }).where(eq(users.username, username)).returning();
  await closeDatabase();
  if (changed.length === 0) throw new Error(`Nobody in ${where} is called "${username}". Sign up in the app first.`);
  console.log(`${username} now has the role "${role}" in ${where}.`);
});
