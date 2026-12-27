import "server-only";
import crypto from "node:crypto";
import { localDay } from "../format";
import { todos } from "../jobs";
import type { BoardData } from "../view";
import { readDb, readProfile } from "./store";

/** What the board shows, or only `unchanged` when the caller already has this snapshot (it polls every few seconds). */
export function boardData(known?: string | null, now = new Date()): BoardData | { unchanged: true } {
  const db = readDb();
  const p = readProfile();
  const profile: BoardData["profile"] = {
    skills: p.skills,
    keywords: p.keywords,
    onboarding: p.onboarding,
    pay: p.pay,
    targetCompanies: p.targetCompanies,
    weeklyGoal: p.weeklyGoal,
    cvFileName: p.cv?.fileName,
    cvHash: p.cv?.hash,
    // Lets the cards highlight the skills found in the CV.
    cvText: p.cv?.text,
  };
  // Every write to the offers raises db.version. A new day changes what is due.
  const tag = crypto.createHash("sha1").update(JSON.stringify([db.version, localDay(now), profile])).digest("hex");
  if (known === tag) return { unchanged: true };
  const jobs = Object.values(db.jobs).map(({ description: _d, ...j }) => j);
  return {
    tag,
    now: now.toISOString(),
    jobs,
    lastScan: db.scans.at(-1),
    morning: db.morning,
    todos: todos(jobs, p.cv?.hash, now.getTime(), db.companies),
    companies: db.companies ?? {},
    mailCheckedAt: db.mailCheckedAt,
    learningPlan: db.learningPlan,
    profile,
  };
}
