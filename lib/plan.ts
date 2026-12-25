import { localDay, plural } from "./format";
import { hotOffers, sendQueue, targetsToCheck, type QueueItem, type Todo } from "./jobs";
import type { TargetCompany } from "./types";
import type { BoardData } from "./view";

/** How soon an entry has to be dealt with; the list of the day follows this order. */
export const URGENCY = { deadline: 0, soon: 1, send: 2, keepGoing: 3, sorting: 4, calm: 5 } as const;

export type PlanItem = { key: string; urgency: number; date?: string } & (
  | { type: "todo"; todo: Todo }
  | { type: "followUps"; jobIds: string[] }
  | { type: "send"; item: QueueItem }
  | { type: "hot"; jobId: string }
  | { type: "inbox" }
  | { type: "targets"; targets: TargetCompany[] }
  | { type: "noTargets" }
  | { type: "research"; jobIds: string[] }
);

const HOT_SHOWN = 3;
/** Preparing for a talk is urgent this many days ahead. */
const PREP_DAYS = 3;

function urgencyOf(t: Todo, today: string, soon: string): number {
  switch (t.kind) {
    case "decide":
    case "next_step":
      return URGENCY.deadline;
    case "debrief":
      return URGENCY.soon;
    case "interview_prep":
      return t.date && t.date <= soon ? URGENCY.soon : URGENCY.sorting;
    case "expiring":
      return t.date && t.date < today ? URGENCY.keepGoing : URGENCY.soon;
    case "outdated_fit":
      return URGENCY.calm;
    case "follow_up":
      return t.giveUp ? URGENCY.calm : URGENCY.keepGoing;
    default:
      return URGENCY.keepGoing;
  }
}

/** Everything for today in one order: dates others wait for, then applications, then tidying up. */
export function dayPlan(data: Pick<BoardData, "todos" | "jobs" | "now" | "profile">): PlanItem[] {
  const now = Date.parse(data.now);
  const today = localDay(new Date(now));
  const soon = localDay(new Date(now + PREP_DAYS * 86_400_000));
  const queue = sendQueue(data.jobs, now);
  const out: PlanItem[] = [];

  const followUps = data.todos.filter((t) => t.kind === "follow_up" && !t.giveUp);
  if (followUps.length > 1) out.push({ type: "followUps", key: "follow-ups", urgency: URGENCY.keepGoing, jobIds: followUps.map((t) => t.jobId) });
  for (const t of data.todos) {
    if (t.kind === "research" || (followUps.length > 1 && followUps.includes(t))) continue;
    // A waiting offer that is already in the queue is not repeated.
    if (t.kind === "stuck" && queue.some((q) => q.jobId === t.jobId)) continue;
    out.push({ type: "todo", key: `${t.jobId}${t.kind}${t.date ?? ""}${t.short}`, urgency: urgencyOf(t, today, soon), date: t.date, todo: t });
  }
  for (const j of hotOffers(data.jobs, now).slice(0, HOT_SHOWN)) out.push({ type: "hot", key: `hot-${j.id}`, urgency: URGENCY.send, jobId: j.id });
  for (const q of queue) out.push({ type: "send", key: `send-${q.jobId}`, urgency: q.ready ? URGENCY.send : URGENCY.keepGoing, item: q });
  if (data.jobs.some((j) => j.status === "new")) out.push({ type: "inbox", key: "inbox", urgency: URGENCY.sorting });

  const targets = targetsToCheck(data.profile.targetCompanies, now);
  if (targets.length) out.push({ type: "targets", key: "targets", urgency: URGENCY.calm, targets });
  if (data.profile.cvFileName && !data.profile.targetCompanies?.length) out.push({ type: "noTargets", key: "no-targets", urgency: URGENCY.calm });
  const research = data.todos.filter((t) => t.kind === "research");
  if (research.length) out.push({ type: "research", key: "research", urgency: URGENCY.calm, jobIds: research.map((t) => t.jobId) });

  // Within one urgency the nearest date goes first; the rest keeps the order it was added in.
  return out.map((x, i) => ({ x, i })).sort((a, b) => a.x.urgency - b.x.urgency || (a.x.date ?? "9").localeCompare(b.x.date ?? "9") || a.i - b.i).map(({ x }) => x);
}

/** The number on the "Dziś" tab: what waits for the user, without the hints. */
export const todayCount = (data: Parameters<typeof dayPlan>[0]): number => dayPlan(data).filter((x) => x.urgency < URGENCY.calm).length;

/** "dziś", "jutro", "za 3 dni", "2 dni po terminie" next to a task. */
export function dueLabel(date: string, today: string): string {
  const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
  if (days === 0) return "dziś";
  if (days === 1) return "jutro";
  const n = Math.abs(days);
  const span = `${n} ${plural(n, "dzień", "dni", "dni")}`;
  return days > 0 ? `za ${span}` : `${span} po terminie`;
}
