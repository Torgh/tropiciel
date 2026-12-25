import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REFRESH_CV } from "../cvCheck";
import { addDemo } from "../demo";
import { todos } from "../jobs";
import { saveDocument, savePackage } from "./jobOps";
import { fromBoard } from "./route";
import { readDb, updateDb, updateProfile } from "./store";
import { isTailoring, restorePreviousCv, REVISE_TOOLS, startRevision, startTailoring, TAILOR_TOOLS, tailorStates } from "./tailor";

const before = process.env.TROPICIEL_HOME;
let home: string;
const cv = { fileName: "cv.md", uploadedAt: "2026-12-01T00:00:00Z", hash: "h", text: "Jan Testowy" };
const states = () => Object.fromEntries(Object.entries(tailorStates()).map(([id, s]) => [id, s.state]));

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-tailor-"));
  process.env.TROPICIEL_HOME = home;
  delete (globalThis as { tropicielTailor?: unknown }).tropicielTailor;
  await updateDb((db) => addDemo(db));
});
afterEach(() => {
  fs.rmSync(home, { recursive: true, force: true });
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
});

describe("tailoring from the board", () => {
  it("works through the queue one offer at a time", async () => {
    await updateProfile((p) => void (p.cv = cv));
    let running = 0;
    let most = 0;
    const claude = vi.fn(async (prompt: string, tools: string[]) => {
      most = Math.max(most, ++running);
      const id = prompt.match(/oferty (\S+)/)![1];
      expect(tools).toEqual(TAILOR_TOOLS);
      if (id === "demo-3") throw new Error("Claude: przekroczony czas");
      if (id === "demo-2") await savePackage(id, { cv: "# Jan" });
      running--;
      return "ok";
    });
    startTailoring(["demo-2", "demo-4"], claude);
    startTailoring(["demo-4", "demo-3"], claude);
    await vi.waitFor(() => expect(states()).toEqual({ "demo-2": "done", "demo-4": "failed", "demo-3": "failed" }));
    expect(claude).toHaveBeenCalledTimes(3);
    expect(most).toBe(1);
    expect(tailorStates()["demo-4"].error).toMatch(/nie zapisał CV/);
    expect(tailorStates()["demo-3"].error).toMatch(/przekroczony czas/);
  });

  it("refuses without a CV, for unknown offers and where a tailored CV exists", async () => {
    const claude = vi.fn(async () => "");
    expect(() => startTailoring(["demo-2"], claude)).toThrow(/wgraj swoje CV/);
    await updateProfile((p) => void (p.cv = cv));
    expect(() => startTailoring(["nope"], claude)).toThrow(/Nie ma oferty/);
    expect(() => startTailoring(["demo-6"], claude)).toThrow(/ma już dopasowane CV/);
    expect(claude).not.toHaveBeenCalled();
  });

  it("revises a CV, keeps the version before and can bring it back", async () => {
    await updateProfile((p) => void (p.cv = cv));
    await savePackage("demo-6", { cv: "# Jan\n\n- stary" });
    const claude = vi.fn(async (prompt: string, tools: string[]) => {
      expect(tools).toEqual(REVISE_TOOLS);
      expect(prompt).toContain('"skróć  CV"'.replace("  ", " "));
      expect(isTailoring("demo-6")).toBe(true);
      await savePackage("demo-6", { cv: "# Jan\n\n- wersja pośrednia" });
      await savePackage("demo-6", { cv: "# Jan\n\n- nowy" });
      return "ok";
    });
    startRevision("demo-6", "skróć \n CV", claude);
    expect(() => startRevision("demo-6", "jeszcze raz", claude)).toThrow(/już pracuje/);
    await vi.waitFor(() => expect(states()).toEqual({ "demo-6": "done" }));
    const job = () => readDb().jobs["demo-6"];
    expect([job().documents!.cv!.markdown, job().previousCv!.markdown]).toEqual(["# Jan\n\n- nowy", "# Jan\n\n- stary"]);
    await restorePreviousCv("demo-6");
    expect([job().documents!.cv!.markdown, job().previousCv!.markdown]).toEqual(["# Jan\n\n- stary", "# Jan\n\n- nowy"]);

    startRevision("demo-6", "dopisz doktorat", async () => "nie ma tego w CV");
    await vi.waitFor(() => expect(tailorStates()["demo-6"].error).toMatch(/nic nie zmienił/));
    expect(job().documents!.cv!.markdown).toBe("# Jan\n\n- stary");
    expect(() => startRevision("demo-2", "skróć", claude)).toThrow(/nie ma jeszcze/);
    expect(() => startRevision("demo-6", " ", claude)).toThrow(/co poprawić/);
  });

  it("notices that a CV was made from an older one", async () => {
    await updateProfile((p) => void (p.cv = cv));
    await savePackage("demo-6", { cv: "# Jan" });
    const outdated = (hash: string) => todos(Object.values(readDb().jobs), hash).filter((t) => t.kind === "outdated_cv").map((t) => t.jobId);
    expect(outdated("h")).toEqual([]);
    expect(outdated("h2")).toEqual(["demo-6"]);
    await updateProfile((p) => void (p.cv = { ...cv, hash: "h2" }));
    // The user's own edit does not bring it up to date, Claude's does.
    await saveDocument("demo-6", "cv", "# Jan, poprawka");
    expect(outdated("h2")).toEqual(["demo-6"]);
    await saveDocument("demo-6", "cv", "# Jan z nowego CV", undefined, true);
    expect(outdated("h2")).toEqual([]);
  });

  it("keeps the outdated mark after a small change, not after a refresh", async () => {
    await updateProfile((p) => void (p.cv = cv));
    await savePackage("demo-6", { cv: "# Jan" });
    await updateProfile((p) => void (p.cv = { ...cv, hash: "h2" }));
    const hash = () => readDb().jobs["demo-6"].documents!.cv!.cvHash;
    startRevision("demo-6", "skróć", async () => (await savePackage("demo-6", { cv: "# J" }), "ok"));
    await vi.waitFor(() => expect(states()).toEqual({ "demo-6": "done" }));
    expect(hash()).toBe("h");
    startRevision("demo-6", REFRESH_CV, async () => (await savePackage("demo-6", { cv: "# Jan 2" }), "ok"));
    await vi.waitFor(() => expect(states()).toEqual({ "demo-6": "done" }));
    expect(hash()).toBe("h2");
  });

  it("only lets Claude read and save", () => {
    expect(REVISE_TOOLS).toEqual([...TAILOR_TOOLS, "mcp__tropiciel__get_document"]);
    expect(TAILOR_TOOLS).toEqual(["mcp__tropiciel__get_profile", "mcp__tropiciel__get_job", "mcp__tropiciel__save_application_package"]);
  });

  it("takes requests from the board only", () => {
    const req = (headers: Record<string, string>) => new Request("http://127.0.0.1:3100/api/tailor", { method: "POST", headers });
    const json = { "content-type": "application/json", host: "127.0.0.1:3100" };
    expect(fromBoard(req({ ...json, "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(fromBoard(req({ ...json, "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(fromBoard(req({ ...json, host: "evil.example" }))).toBe(false);
    expect(fromBoard(req({ "content-type": "text/plain", host: "127.0.0.1:3100" }))).toBe(false);
  });
});
