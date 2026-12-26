import { mkdirSync, renameSync, statSync } from "fs";
import path from "path";
import { readBackup, writeBackup } from "./backup-file";
import { openDatabase, run } from "./open-database";

// npm run backup [folder]
await run(async () => {
  const folder = process.argv[2] ?? process.env.BACKUP_DIR ?? "backups";
  const { db, closeDatabase, where } = await openDatabase();
  mkdirSync(folder, { recursive: true });
  const file = path.join(folder, `glimmer-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.jsonl.gz`);
  // The final name appears only once the file has been read back and checked.
  await writeBackup(db, `${file}.part`);
  const counts = await readBackup(`${file}.part`, async () => {});
  renameSync(`${file}.part`, file);
  await closeDatabase();
  console.log(`Backed up ${where} to ${path.resolve(file)} (${Math.ceil(statSync(file).size / 1024)} KB)`);
  console.table(counts);
  console.log("It holds private messages and email addresses, so keep it somewhere safe.");
});
