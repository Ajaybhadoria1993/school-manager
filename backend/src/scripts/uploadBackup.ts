/**
 * Keeps a copy of a database backup in R2, under backups/. The backup comes on standard input (deploy/backup.sh runs this inside the
 * API container):
 *   node dist/scripts/uploadBackup.js school_erp-2026-12-20-0230.archive.gz < school_erp-2026-12-20-0230.archive.gz
 */
import { objectStore } from "../main/storage/objectStore";

async function main() {
  const name = process.argv[2];
  if (!name) throw new Error("Give the backup's file name");

  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
  const backup = Buffer.concat(chunks);
  if (backup.length === 0) throw new Error("The backup is empty");

  await objectStore().put(`backups/${name}`, backup, "application/gzip");
  console.log(`copied to R2: backups/${name} (${backup.length} bytes)`);
}

main().catch((err: Error) => {
  console.error(`The backup was not copied to R2: ${err.message}`);
  process.exit(1);
});
