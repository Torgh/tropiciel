import { describe, expect, it } from "vitest";
import type { Todo } from "./jobs";
import { dayPlan, dueLabel, todayCount } from "./plan";
import type { Job } from "./types";

const NOW = "2026-03-10T10:00:00.000Z";
const todo = (kind: Todo["kind"], jobId: string, over: Partial<Todo> = {}): Todo => ({ jobId, kind, text: jobId, short: jobId, ...over });
const job = (id: string, over: Partial<Job>): Job =>
  ({ id, key: id, title: id, company: id, url: "", source: "other", links: [], salaries: [], skills: [], foundAt: NOW, updatedAt: NOW, statusChangedAt: NOW, status: "interesting", ...over }) as Job;
const board = (todos: Todo[], jobs: Job[] = []) => ({ todos, jobs, now: NOW, profile: {} }) as unknown as Parameters<typeof dayPlan>[0];
const names = (d: Parameters<typeof dayPlan>[0]) => dayPlan(d).map((x) => (x.type === "todo" ? `${x.todo.kind}:${x.todo.jobId}` : x.key));

describe("dayPlan", () => {
  it("puts dates before sending and sending before tidying up", () => {
    const ready = job("ready", { documents: { cv: { markdown: "x", updatedAt: NOW } } } as Partial<Job>);
    const todos = [todo("outdated_fit", "a"), todo("follow_up", "b"), todo("interview_prep", "late", { date: "2026-03-20" }), todo("interview_prep", "near", { date: "2026-03-12" }), todo("decide", "offer", { date: "2026-03-12" }), todo("next_step", "talk", { date: "2026-03-10" })];
    expect(names(board(todos, [ready, job("bare", {})]))).toEqual(["next_step:talk", "decide:offer", "interview_prep:near", "send-ready", "follow_up:b", "send-bare", "interview_prep:late", "outdated_fit:a"]);
  });

  it("joins follow-ups into one entry, but not the ones to give up on", () => {
    const d = board([todo("follow_up", "a"), todo("follow_up", "b"), todo("follow_up", "c", { giveUp: true })]);
    expect(names(d)).toEqual(["follow-ups", "follow_up:c"]);
    expect(dayPlan(d)[0]).toMatchObject({ jobIds: ["a", "b"] });
    expect(todayCount(d)).toBe(1);
  });

  it("says how far a date is", () => {
    expect(["2026-03-10", "2026-03-11", "2026-03-13", "2026-03-09", "2026-03-05"].map((x) => dueLabel(x, "2026-03-10"))).toEqual(["dziś", "jutro", "za 3 dni", "1 dzień po terminie", "5 dni po terminie"]);
  });
});
