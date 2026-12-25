import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDemo } from "../demo";
import { savePackage } from "./jobOps";
import { fromBoard } from "./route";
import { updateDb, updateProfile } from "./store";
import { startTailoring, TAILOR_TOOLS, tailorStates } from "./tailor";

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

  it("only lets Claude read and save", () => {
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
