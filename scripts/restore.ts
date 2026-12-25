/**
 * Earlier versions of the board and the settings (folder "kopie" in TROPICIEL_HOME):
 *   bun scripts/restore.ts          list them
 *   bun scripts/restore.ts <name>   put one back; the current version is kept first
 */
import { dataDir, restoreSnapshot, snapshots } from "../lib/server/store";

const name = process.argv[2];
if (name) {
  await restoreSnapshot(name);
  console.log(`Przywrócono ${name}. Poprzedni stan też jest w kopiach.`);
} else {
  console.log(`Kopie w ${dataDir()}:`);
  for (const [kind, label] of [["jobs", "Oferty"], ["profile", "Ustawienia i CV"]] as const) {
    const list = snapshots(kind);
    console.log(`\n${label}${list.length ? "" : ": brak kopii"}`);
    for (const s of list) console.log(`  ${s.name}  (${new Date(s.at).toLocaleString("pl-PL")})`);
  }
  console.log("\nPrzywrócenie: bun run restore <nazwa pliku>");
}
