import { describe, expect, it } from "vitest";
import { addStep, allSteps, isTask } from "./steps";
import type { Job } from "./types";

const TODAY = "2026-11-10";
const talk = { text: "Rozmowa techniczna", date: "2026-11-12", time: "10:00", kind: "interview" as const };
const task = { text: "Zadanie", date: "2026-11-15", kind: "task" as const };

describe("steps", () => {
  it("keeps an interview when a task arrives, the nearest first", () => {
    const job: Pick<Job, "nextStep" | "moreSteps"> = {};
    addStep(job, task, TODAY, true);
    addStep(job, talk, TODAY, true);
    expect(job.nextStep).toEqual(talk);
    expect(job.moreSteps).toEqual([task]);
  });

  it("moves an interview instead of doubling it, and drops steps already past", () => {
    const job = { nextStep: { text: "Rozmowa HR", date: "2026-11-01" }, moreSteps: [talk] };
    addStep(job, { ...talk, date: "2026-11-13" }, TODAY, true);
    expect(allSteps(job)).toEqual([{ ...talk, date: "2026-11-13" }]);
    addStep(job, { text: "Rozmowa z CTO", date: "2026-11-20" }, TODAY);
    expect(allSteps(job)).toHaveLength(2);
  });

  it("does not let an old message replace the plan", () => {
    const job = { nextStep: talk };
    addStep(job, { text: "Rozmowa HR", date: "2026-11-02", kind: "interview" }, TODAY, true);
    expect(allSteps(job)).toEqual([talk]);
  });

  it("recognises a task written by hand", () => {
    expect(isTask({ text: "Zadanie domowe" })).toBe(true);
    expect(isTask({ text: "Rozmowa o zadaniu", kind: "interview" })).toBe(false);
  });
});
