/**
 * The scheduled morning run (scripts/windows/install.ps1): scan, check which offers are still up, let Claude rate the new
 * ones and prepare packages (when turned on in Ustawienia), then a Windows notification.
 *   bun scripts/morning.ts [--no-notify]
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { morning } from "../lib/server/morning";

const { errors, note } = await morning((line) => console.log(line));
if (note) {
  console.log([note.title, ...note.lines].join("\n  "));
  if (process.platform === "win32" && !process.argv.includes("--no-notify")) {
    const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", fileURLToPath(new URL("windows/notify.ps1", import.meta.url))], {
      env: { ...process.env, TROPICIEL_NOTE_TITLE: note.title, TROPICIEL_NOTE_TEXT: note.lines.join("\n") },
      encoding: "utf8",
      windowsHide: true,
    });
    if (r.status) console.log(`Powiadomienie: ${r.stderr}`);
  }
}
process.exit(errors.length ? 1 : 0);
