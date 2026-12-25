import type { Job, NextStep } from "./types";

/**
 * What is planned with an application. `nextStep` is the nearest step and the one the board shows, `moreSteps` the later
 * ones (a home assignment due after an interview), in order.
 */
type Planned = Pick<Job, "nextStep" | "moreSteps">;

export const allSteps = (job: Planned): NextStep[] => [...(job.nextStep ? [job.nextStep] : []), ...(job.moreSteps ?? [])];

/** Steps written by hand have no kind: their text tells. */
export function stepKind(step: NextStep): NextStep["kind"] {
  if (step.kind) return step.kind;
  if (/zadani|home ?work|assignment/i.test(step.text)) return "task";
  return /rozmow|interview/i.test(step.text) ? "interview" : undefined;
}

export const isTask = (step: NextStep) => stepKind(step) === "task";

export const sameStep = (a: NextStep, b: NextStep) => a.text === b.text && a.date === b.date && a.time === b.time;

const order = (s: NextStep) => (s.date ? `${s.date} ${s.time ?? ""}` : "9");

export function setSteps(job: Planned, steps: NextStep[]) {
  const [first, ...rest] = [...steps].sort((a, b) => order(a).localeCompare(order(b)));
  if (first) job.nextStep = first;
  else delete job.nextStep;
  if (rest.length) job.moreSteps = rest;
  else delete job.moreSteps;
}

/**
 * Plans one more step beside the others. Those whose day has passed are done with. `instead` (an e-mail from the company)
 * also replaces the planned step of the same kind: a new date for an interview is that interview moved.
 */
export function addStep(job: Planned, step: NextStep, today: string, instead = false) {
  const current = allSteps(job).filter((s) => !s.date || s.date >= today);
  // An old message found late does not push out what is planned.
  if (step.date && step.date < today && current.length) return;
  const kind = stepKind(step);
  setSteps(job, [...current.filter((s) => !sameStep(s, step) && !(instead && kind && stepKind(s) === kind)), step]);
}
