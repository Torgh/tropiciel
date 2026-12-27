import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { Job } from "../types";
import type { BoardData } from "../view";
import { boardData } from "./board";
import { patchJobs } from "./jobOps";
import { updateDb, updateProfile } from "./store";

const before = process.env.TROPICIEL_HOME;
const home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-board-"));
const now = new Date(2026, 11, 28, 10, 0);
const full = (known?: string) => boardData(known, now) as BoardData;

beforeEach(async () => {
  process.env.TROPICIEL_HOME = home;
  const at = "2026-12-01T10:00:00Z";
  const job: Job = { id: "a", key: "k", title: "Dev", company: "Acme", url: "https://a/1", source: "other", links: [], salaries: [], skills: [], foundAt: at, updatedAt: at, status: "new", statusChangedAt: at, description: "long" };
  await updateDb((db) => {
    db.jobs = { a: job };
  });
});

afterAll(() => {
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
  fs.rmSync(home, { recursive: true, force: true });
});

describe("boardData", () => {
  it("sends the board without descriptions, then only says that nothing changed", () => {
    const first = full();
    expect(first.jobs).toHaveLength(1);
    expect(first.jobs[0].description).toBeUndefined();
    expect(boardData(first.tag, now)).toEqual({ unchanged: true });
  });

  it("sends everything after a change to a card, to the profile, and on a new day", async () => {
    const first = full();
    await patchJobs(["a"], { status: "interesting" });
    const second = full(first.tag);
    expect(second.jobs[0].status).toBe("interesting");
    await updateProfile((p) => {
      p.keywords = ["kotlin"];
    });
    const third = full(second.tag);
    expect(third.profile.keywords).toEqual(["kotlin"]);
    expect(boardData(third.tag, new Date(2026, 11, 29, 0, 5))).toHaveProperty("jobs");
  });

  // After a failed save the board asks without a tag: only then does the card on screen go back to what is saved.
  it("gives the saved state to a board that asks without a tag, also when a save failed", async () => {
    const first = full();
    await expect(patchJobs(["a", "missing"], { status: "applied" })).rejects.toThrow();
    expect(boardData(first.tag, now)).toEqual({ unchanged: true });
    expect(full("").jobs[0].status).toBe("new");
  });
});
