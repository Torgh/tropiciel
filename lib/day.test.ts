import { describe, expect, it } from "vitest";
import { computeFunnel } from "./insights";
import { todos } from "./jobs";
import type { Job } from "./types";

// Just after midnight UTC is still on the previous day in Poland: dates follow the user's clock.
const midnight = new Date(2026, 11, 28, 0, 30).getTime();
const at = "2026-12-20T10:00:00Z";
const job = (patch: Partial<Job>): Job => ({ id: "a", key: "k", title: "Dev", company: "Acme", url: "https://a/1", source: "other", links: [], salaries: [], skills: [], foundAt: at, updatedAt: at, status: "applying", statusChangedAt: at, ...patch });

describe("the user's day just after midnight", () => {
  it("lists a step planned for today", () => {
    const list = todos([job({ nextStep: { text: "Zadanie", date: "2026-12-28" } })], undefined, midnight);
    expect(list.some((t) => t.kind === "next_step")).toBe(true);
  });

  it("starts a new week on Monday", () => {
    const { weekly } = computeFunnel([job({ status: "applied", appliedAt: "2026-12-28" })], midnight);
    expect(weekly.at(-1)).toEqual({ week: "2026-12-28", applied: 1 });
    expect(new Set(weekly.map((w) => w.week)).size).toBe(8);
  });
});
