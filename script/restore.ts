import { restoreBackup } from "./backup-file";
import { openDatabase, run } from "./open-database";

// npm run restore <file>
await run(async () => {
  const file = process.argv[2];
  if (!file) throw new Error("Usage: npm run restore <backup file>");
  const { db, closeDatabase, where } = await openDatabase();
  const counts = await restoreBackup(db, file);
  await closeDatabase();
  console.log(`Restored ${file} into ${where}`);
  console.table(counts);
});
