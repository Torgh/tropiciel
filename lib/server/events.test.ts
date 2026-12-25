import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { followUpState } from "../followup";
import { computeFunnel } from "../insights";
import { todos } from "../jobs";
import type { Job } from "../types";
import { logEvents, patchJobs } from "./jobOps";
import { readDb, updateDb } from "./store";

const before = process.env.TROPICIEL_HOME;
const home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-events-"));
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const day = (days: number) => ago(days).slice(0, 10);
const card = () => readDb().jobs.a;

beforeEach(async () => {
  process.env.TROPICIEL_HOME = home;
  const job: Job = { id: "a", key: "k", title: "Dev", company: "Acme", url: "https://a/1", source: "other", links: [], salaries: [], skills: [], foundAt: ago(30), updatedAt: ago(30), status: "interesting", statusChangedAt: ago(30) };
  await updateDb((db) => {
    db.jobs = { a: job };
  });
});

afterAll(() => {
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
  fs.rmSync(home, { recursive: true, force: true });
});

describe("events recorded late", () => {
  it("counts the silence from the day of sending", async () => {
    await logEvents([{ job_id: "a", kind: "sent", text: "Wysłano", at: ago(10) }]);
    expect(followUpState(card())).toMatchObject({ due: true, quietDays: 10 });
  });

  it("does so for a date entered on the board or corrected later", async () => {
    await patchJobs(["a"], { status: "applied", appliedAt: day(9) });
    expect(followUpState(card())?.due).toBe(true);
    await patchJobs(["a"], { appliedAt: day(3) });
    expect(followUpState(card())).toMatchObject({ due: false });
    expect(followUpState(card())!.quietDays).toBeLessThanOrEqual(3);
  });

  it("keeps a rejected card closed when an older invitation turns up", async () => {
    await logEvents([{ job_id: "a", kind: "sent", text: "w", at: ago(20) }, { job_id: "a", kind: "rejection", text: "Odmowa", at: ago(2) }]);
    await logEvents([{ job_id: "a", kind: "interview_invite", text: "Rozmowa HR", at: ago(9), date: day(6) }]);
    expect(card()).toMatchObject({ status: "closed", closedReason: "rejected" });
    expect(card().nextStep).toBeUndefined();
    expect(computeFunnel([card()]).stages.find((s) => s.key === "interview")!.count).toBe(1);
    // A newer one means the company changed its mind.
    await logEvents([{ job_id: "a", kind: "interview_invite", text: "Jednak rozmowa", at: ago(0), date: day(-2) }]);
    expect(card().status).toBe("interview");
  });

  it("does not close a card on a rejection older than the invitation", async () => {
    await logEvents([{ job_id: "a", kind: "interview_invite", text: "Rozmowa", at: ago(1), date: day(-3) }, { job_id: "a", kind: "rejection", text: "Odmowa na inną rolę", at: ago(8) }]);
    expect(card()).toMatchObject({ status: "interview", nextStep: { text: "Rozmowa" } });
  });
});

describe("planned dates", () => {
  it("records a screenshot sent twice once, and keeps the interview beside a task", async () => {
    const invite = { job_id: "a", kind: "interview_invite" as const, at: ago(1), date: day(-4), time: "10:00" };
    await logEvents([{ ...invite, text: "Zapraszamy" }]);
    await logEvents([{ ...invite, text: "Zaproszenie na rozmowę", at: ago(0) }]);
    expect(card().events).toHaveLength(1);
    await logEvents([{ job_id: "a", kind: "task", text: "Zadanie", date: day(-8) }]);
    expect(card().nextStep).toMatchObject({ date: day(-4), time: "10:00" });
    expect(card().moreSteps).toMatchObject([{ text: "Zadanie", date: day(-8) }]);
    await patchJobs(["a"], { nextStep: null });
    expect(card().nextStep).toMatchObject({ text: "Zadanie" });
    expect(card().moreSteps).toBeUndefined();
  });

  it("drops every planned date on a rejection", async () => {
    await logEvents([{ job_id: "a", kind: "interview_invite", text: "Rozmowa", date: day(-2) }, { job_id: "a", kind: "task", text: "Zadanie", date: day(-8) }]);
    await logEvents([{ job_id: "a", kind: "rejection", text: "Odmowa" }]);
    expect(card().nextStep).toBeUndefined();
    expect(card().moreSteps).toBeUndefined();
  });

  it("reminds to answer an offer in time", async () => {
    await logEvents([{ job_id: "a", kind: "offer", text: "Oferta", date: day(-2) }]);
    expect(card()).toMatchObject({ status: "offer", decideBy: day(-2) });
    expect(todos([card()], undefined).find((t) => t.kind === "decide")).toMatchObject({ short: "Odpowiedz na ofertę", date: day(-2) });
    await patchJobs(["a"], { decideBy: day(-20) });
    expect(todos([card()], undefined).some((t) => t.kind === "decide")).toBe(false);
    await patchJobs(["a"], { decideBy: null });
    expect(card().decideBy).toBeUndefined();
  });

  it("asks for an overdue task, not how the interview went", async () => {
    await patchJobs(["a"], { status: "interview" });
    await logEvents([{ job_id: "a", kind: "task", text: "Zadanie", date: day(1) }]);
    const list = todos([card()], undefined);
    expect(list.some((t) => t.kind === "debrief")).toBe(false);
    expect(list.find((t) => t.kind === "next_step")?.short).toMatch(/Minął termin: Zadanie/);
  });
});
