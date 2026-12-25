import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDemo, removeDemo } from "../demo";
import { readDb, readProfile, restoreSnapshot, snapshots, updateDb, updateProfile } from "./store";

const before = process.env.TROPICIEL_HOME;
const NOW = Date.parse("2026-12-20T12:00:00Z");
const HOUR = 3_600_000;
let home: string;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-kopie-"));
  process.env.TROPICIEL_HOME = home;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(home, { recursive: true, force: true });
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
});

describe("earlier versions of the data", () => {
  it("keeps one before a change, at most every few hours, and only the newest thirty", async () => {
    await updateDb((db) => addDemo(db));
    expect(snapshots("jobs")).toHaveLength(0); // nothing to keep yet
    await updateDb(() => {});
    await updateDb(() => {});
    expect(snapshots("jobs")).toHaveLength(1);
    for (let i = 1; i <= 40; i++) {
      vi.setSystemTime(NOW + i * 5 * HOUR);
      await updateDb(() => {});
    }
    expect(snapshots("jobs")).toHaveLength(30);
    expect(snapshots("jobs")[0].at).toBe(NOW + 200 * HOUR);
    expect(snapshots("profile")).toHaveLength(0);
  });

  it("brings a cleared board back, and the restore can be undone", async () => {
    await updateDb((db) => addDemo(db));
    await updateDb((db) => removeDemo(db));
    const cleared = readDb().version;
    const [copy] = snapshots("jobs");
    vi.setSystemTime(NOW + 1000);
    await restoreSnapshot(copy.name);
    expect(Object.keys(readDb().jobs)).toHaveLength(9);
    expect(readDb().version).toBeGreaterThan(cleared);
    await restoreSnapshot(snapshots("jobs")[0].name);
    expect(Object.keys(readDb().jobs)).toHaveLength(0);
  });

  it("keeps the settings too and refuses other files", async () => {
    await updateProfile((p) => void (p.keywords = ["java"]));
    await updateProfile((p) => void (p.keywords = []));
    await restoreSnapshot(snapshots("profile")[0].name);
    expect(readProfile().keywords).toEqual(["java"]);
    await expect(restoreSnapshot("../profile.json")).rejects.toThrow(/Nie ma kopii/);
  });
});
