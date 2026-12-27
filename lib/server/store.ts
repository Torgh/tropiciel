import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEFAULT_PROFILE, type Db, type Job, type Profile, type SkippedOffer } from "../types";

/**
 * Everything lives in one folder (TROPICIEL_HOME, ~/.tropiciel by default), outside the repo:
 *   jobs.json     offers + scan log
 *   profile.json  search settings + CV text
 *   skipped.json  offers the last scans filtered out, with the reason
 *   cv/           the uploaded CV file
 *   kopie/        earlier versions of jobs.json and profile.json (snapshot, restoreSnapshot)
 * The web app and the MCP server both read and write it, so every write takes a lock file.
 */
export function dataDir(): string {
  const dir = dataDirFrom(process.env, os.homedir(), fs.existsSync);
  fs.mkdirSync(path.join(dir, "cv"), { recursive: true });
  return dir;
}

/** The app was called JobDeck before: its variable and its default folder still work, so no data is lost. */
export function dataDirFrom(env: Record<string, string | undefined>, home: string, exists: (p: string) => boolean): string {
  if (env.TROPICIEL_HOME) return env.TROPICIEL_HOME;
  if (env.JOBDECK_HOME) return env.JOBDECK_HOME;
  const dir = path.join(home, ".tropiciel");
  const legacy = path.join(home, ".jobdeck");
  return !exists(dir) && exists(legacy) ? legacy : dir;
}

const file = (name: string) => path.join(dataDir(), name);

function readJson<T>(name: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file(name), "utf8")) as T;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw e;
  }
}

function writeJson(name: string, data: unknown) {
  const target = file(name);
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  // Windows refuses to replace a file another process is reading for a moment: retry briefly.
  for (let i = 0; ; i++) {
    try {
      fs.renameSync(tmp, target);
      return;
    } catch (e) {
      if (i >= 20) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
  }
}

const SNAPSHOT_MS = 4 * 3_600_000;
const SNAPSHOTS_KEPT = 30;
const SNAPSHOT_NAME = /^(jobs|profile)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)\.json$/;
type Snapshotted = "jobs" | "profile";

const snapshotTime = (name: string) => Date.parse(name.match(SNAPSHOT_NAME)![2].replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z/, "T$1:$2:$3.$4Z"));

/** The kept versions of a file, newest first. */
export function snapshots(kind: Snapshotted): { name: string; at: number }[] {
  const dir = file("kopie");
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((n) => n.match(SNAPSHOT_NAME)?.[1] === kind)
    .map((name) => ({ name, at: snapshotTime(name) }))
    .sort((a, b) => b.at - a.at);
}

/**
 * Keeps the file as it was before a change, at most once in a few hours (always with `force`). Call it under the lock.
 * A failed copy (full disk) must not stop the user's own change.
 */
function snapshot(kind: Snapshotted, force = false, now = Date.now()) {
  try {
    const source = file(`${kind}.json`);
    const kept = snapshots(kind);
    if (!fs.existsSync(source) || (!force && kept[0] && now - kept[0].at < SNAPSHOT_MS)) return;
    fs.mkdirSync(file("kopie"), { recursive: true });
    fs.copyFileSync(source, path.join(file("kopie"), `${kind}-${new Date(now).toISOString().replace(/[:.]/g, "-")}.json`));
    for (const old of kept.slice(SNAPSHOTS_KEPT - 1)) fs.rmSync(path.join(file("kopie"), old.name), { force: true });
  } catch (e) {
    console.error(`Tropiciel: nie udało się zapisać kopii ${kind}.json: ${(e as Error).message}`);
  }
}

/** Puts a kept version back; the current file is kept first, so this can be undone the same way. */
export async function restoreSnapshot(name: string): Promise<void> {
  const kind = name.match(SNAPSHOT_NAME)?.[1] as Snapshotted | undefined;
  if (!kind || !snapshots(kind).some((s) => s.name === name)) throw new Error(`Nie ma kopii "${name}".`);
  await withLock(() => {
    const data = JSON.parse(fs.readFileSync(path.join(file("kopie"), name), "utf8")) as { version?: number };
    // A higher version than now, so that an open board notices the change.
    if (kind === "jobs") data.version = Math.max(data.version ?? 0, readDb().version ?? 0) + 1;
    snapshot(kind, true);
    writeJson(`${kind}.json`, data);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Cross-process lock: one writer at a time across the web app, the MCP server and the scan script. */
async function withLock<T>(fn: () => T | Promise<T>): Promise<T> {
  const lock = file("tropiciel.lock");
  for (let i = 0; ; i++) {
    try {
      fs.writeFileSync(lock, String(process.pid), { flag: "wx" });
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > 15_000) fs.rmSync(lock, { force: true });
      } catch {
        /* removed meanwhile */
      }
      if (i > 400) throw new Error("Tropiciel: dane są zablokowane przez inny proces, spróbuj ponownie.");
      await sleep(25);
    }
  }
  try {
    return await fn();
  } finally {
    fs.rmSync(lock, { force: true });
  }
}

/** A new object every time: updateDb changes it in place. */
const emptyDb = (): Db => ({ version: 0, jobs: {}, scans: [] });

export function readDb(): Db {
  return readJson<Db>("jobs.json", emptyDb());
}

/** An offer by its id, which comes from outside: "__proto__" and the like are not offers. */
export function jobIn(db: Db, id: string): Job | undefined {
  if (id === "__proto__" || !Object.hasOwn(db.jobs, id)) return undefined;
  return db.jobs[id];
}

/** Read-modify-write under the lock. `fn` changes the db in place and may return a result. */
export async function updateDb<T>(fn: (db: Db) => T | Promise<T>): Promise<T> {
  return withLock(async () => {
    const db = readDb();
    const result = await fn(db);
    db.version = (db.version ?? 0) + 1;
    snapshot("jobs");
    writeJson("jobs.json", db);
    return result;
  });
}

export function readSkipped(): SkippedOffer[] {
  return readJson<SkippedOffer[]>("skipped.json", []);
}

/** Call it inside updateDb: the same lock covers both files. */
export function writeSkipped(list: SkippedOffer[]) {
  writeJson("skipped.json", list);
}

export function readProfile(): Profile {
  const p = readJson<Partial<Profile>>("profile.json", {});
  return { ...DEFAULT_PROFILE, ...p, sources: { ...DEFAULT_PROFILE.sources, ...p.sources } };
}

export async function updateProfile(fn: (p: Profile) => void): Promise<Profile> {
  return withLock(() => {
    const p = readProfile();
    fn(p);
    p.updatedAt = new Date().toISOString();
    snapshot("profile");
    writeJson("profile.json", p);
    return p;
  });
}

export function cvDir(): string {
  return path.join(dataDir(), "cv");
}

export function newId(): string {
  return crypto.randomBytes(5).toString("base64url");
}

export function hashText(text: string): string {
  return crypto.createHash("sha256").update(text).digest("hex").slice(0, 16);
}
