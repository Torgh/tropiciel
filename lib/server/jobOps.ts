import { companyKey, fold, inboxMismatches } from "../jobs";
import {
  REJECT_REASONS,
  CLOSED_LABEL,
  STATUS_LABEL,
  type AppDoc,
  type Channel,
  type ClosedReason,
  type CompanyInfo,
  type Contact,
  type DismissReason,
  type DocKind,
  type EventKind,
  type Fit,
  type Job,
  type JobEvent,
  type LearningItem,
  type LearningPlan,
  type NextStep,
  type RejectReason,
  type Status,
  type Verdict,
} from "../types";
import { completeFromText } from "../salary";
import { addStep, allSteps, sameStep, setSteps } from "../steps";
import { jobDescription } from "./sources";
import { jobIn, readDb, readProfile, updateDb } from "./store";

export class NotFound extends Error {}

export interface JobPatch {
  status?: Status;
  closedReason?: ClosedReason;
  /** Why the user turned it down; null clears it. */
  dismissReason?: DismissReason | null;
  /** Merged with what is known; an empty string clears a field, null the whole contact. */
  contact?: Contact | null;
  channel?: Channel | null;
  notes?: string;
  starred?: boolean;
  /** Replaces the nearest step; null drops it, and the one after it takes its place. */
  nextStep?: NextStep | null;
  /** One more step beside those planned. */
  addStep?: NextStep;
  /** A step that is done or called off. */
  removeStep?: NextStep;
  appliedAt?: string;
  /** What the company proposed; null clears it. */
  offered?: Job["offered"] | null;
  /** YYYY-MM-DD; null clears. */
  decideBy?: string | null;
  rejectReason?: RejectReason | null;
}

const CONTACT_FIELDS = ["name", "role", "email", "phone", "linkedin"] as const;

/** Freezes the documents that go out with an application. */
function freezeSent(job: Job, now: string) {
  const { cv, letter, answers, message } = job.documents ?? {};
  const documents = { ...(cv && { cv }), ...(letter && { letter }), ...(answers && { answers }), ...(message && { message }) };
  if (Object.keys(documents).length) job.sent = structuredClone({ at: now, documents });
  else delete job.sent;
}

/** Lengths are limited as in real addresses, so that a long run of odd characters does not take long to read. */
const EMAIL = /[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}/;
const AUTOMATIC_NAME = /^(notifications?|jobs?|mailer|system|powiadomienia)\b|no-?reply|do-?not-?reply/i;
const RECRUITING_SYSTEM = /^(greenhouse|lever|workable|teamtailor|smartrecruiters|recruitee|personio|erecruiter|linkedin|pracuj)\b/i;

/** "Anna Nowak <anna@acme.pl>" → the recruiter's name and address; undefined for automatic senders. */
export function contactFrom(from: string | undefined): Contact | undefined {
  const email = from?.match(EMAIL)?.[0];
  if (!email) return undefined;
  const [local, domain] = email.split("@");
  if (AUTOMATIC_NAME.test(local) || domain.split(".").some((part) => RECRUITING_SYSTEM.test(part))) return undefined;
  const name = from!.split("<")[0].replace(/["']/g, "").trim();
  return { email, ...(name && !name.includes("@") && { name }) };
}

/** Addresses for data protection, support and the like: nobody there answers about a recruitment. */
const NOT_RECRUITING = /^(iod|iodo|odo|dpo|rodo|gdpr|privacy|dane|daneosobowe|ochrona|abuse|support|pomoc|help|accommodations?|accessib|compliance|legal|sygnali|whistle|security|fraud|no-?reply|do-?not-?reply)|privacy|rodo|gdpr|danych|daneosobowe|accommodation/i;

/** The address the offer itself gives for applications or questions, if any. */
export function contactInText(text: string): Contact | undefined {
  const email = [...text.matchAll(new RegExp(EMAIL.source, "g"))].map((m) => m[0]).find((e) => !NOT_RECRUITING.test(e.split("@")[0]));
  return email ? { email } : undefined;
}

export function pushEvent(job: Job, event: JobEvent) {
  job.events = [...(job.events ?? []), event].sort((a, b) => a.at.localeCompare(b.at));
}

function cleanStep(step: NextStep | null | undefined): NextStep | undefined {
  const text = step?.text.trim();
  if (!step || !text) return undefined;
  const time = step.date && /^([01]\d|2[0-3]):[0-5]\d$/.test(step.time ?? "") ? step.time : undefined;
  return { text, date: step.date || undefined, ...(time && { time }), ...(step.kind && { kind: step.kind }) };
}

export function applyPatch(job: Job, patch: JobPatch, now = new Date().toISOString(), by: JobEvent["by"] = "app", recordStatus = true, statusAt = now) {
  // An application noted days after it went out: its silence counts from the day it was sent.
  const sentEarlier = patch.appliedAt && patch.appliedAt < now.slice(0, 10) ? `${patch.appliedAt}T12:00:00.000Z` : undefined;
  // Noon stands in only when the hour is not known.
  if (sentEarlier && patch.status === "applied") statusAt = statusAt === now ? sentEarlier : statusAt;
  else if (sentEarlier && job.status === "applied" && !patch.status) {
    job.statusChangedAt = sentEarlier;
    const sent = job.events?.findLast((e) => e.kind === "sent" && e.by === "app");
    if (sent) sent.at = sentEarlier;
  }
  if (patch.status && patch.status !== job.status) {
    const from = job.status;
    job.status = patch.status;
    job.statusChangedAt = statusAt;
    if (patch.status === "applied" && !job.appliedAt) job.appliedAt = statusAt.slice(0, 10);
    if (patch.status === "applied" && (from === "new" || from === "interesting" || from === "applying")) freezeSent(job, statusAt);
    if (patch.status !== "closed") {
      delete job.closedReason;
      delete job.dismissReason;
    }
    // Sorting out the inbox is not part of an application's story.
    if (recordStatus && !(from === "new" && (patch.status === "interesting" || patch.status === "closed"))) {
      const reason = patch.status === "closed" && patch.closedReason ? ` (${CLOSED_LABEL[patch.closedReason]})` : "";
      pushEvent(job, { at: patch.status === "applied" ? statusAt : now, kind: patch.status === "applied" ? "sent" : "status", text: `${STATUS_LABEL[from]} → ${STATUS_LABEL[patch.status]}${reason}`, by });
    }
  }
  if (patch.status === "closed" || job.status === "closed") {
    if (patch.closedReason) job.closedReason = patch.closedReason;
    else job.closedReason ??= "not_for_me";
  }
  if (patch.dismissReason !== undefined) {
    if (patch.dismissReason) job.dismissReason = patch.dismissReason;
    else delete job.dismissReason;
  }
  if (patch.channel !== undefined) {
    if (patch.channel) job.channel = patch.channel;
    else delete job.channel;
  }
  if (patch.contact === null) delete job.contact;
  else if (patch.contact) {
    const merged = { ...job.contact, ...patch.contact };
    const contact = Object.fromEntries(CONTACT_FIELDS.map((k) => [k, merged[k]?.trim()]).filter(([, v]) => v)) as Contact;
    if (Object.keys(contact).length) job.contact = contact;
    else delete job.contact;
  }
  if (patch.notes !== undefined) job.notes = patch.notes || undefined;
  if (patch.starred !== undefined) job.starred = patch.starred || undefined;
  if (patch.appliedAt !== undefined) job.appliedAt = patch.appliedAt || undefined;
  if (patch.offered !== undefined) {
    const o = patch.offered;
    if (o && Number.isFinite(o.monthly) && o.monthly > 0 && (o.contract === "b2b" || o.contract === "uop")) job.offered = { monthly: Math.round(o.monthly), contract: o.contract };
    else delete job.offered;
  }
  if (patch.decideBy !== undefined) {
    if (patch.decideBy && /^\d{4}-\d{2}-\d{2}$/.test(patch.decideBy)) job.decideBy = patch.decideBy;
    else delete job.decideBy;
  }
  if (patch.rejectReason !== undefined) {
    if (patch.rejectReason && REJECT_REASONS.includes(patch.rejectReason)) job.rejectReason = patch.rejectReason;
    else delete job.rejectReason;
  }
  if (patch.nextStep !== undefined) {
    const step = cleanStep(patch.nextStep);
    // Moving a step to another day does not change what it is.
    if (step && !step.kind && step.text === job.nextStep?.text && job.nextStep.kind) step.kind = job.nextStep.kind;
    setSteps(job, [...(step ? [step] : []), ...(job.moreSteps ?? [])]);
  }
  const extra = cleanStep(patch.addStep);
  if (extra) addStep(job, extra, now.slice(0, 10));
  if (patch.removeStep) {
    const gone = patch.removeStep;
    setSteps(job, allSteps(job).filter((s) => !sameStep(s, gone)));
  }
  job.updatedAt = now;
}

export function patchJobs(ids: string[], patch: JobPatch): Promise<Job[]> {
  return updateDb((db) => {
    return ids.map((id) => {
      const job = jobIn(db, id);
      if (!job) throw new NotFound(`Nie ma oferty o id "${id}".`);
      applyPatch(job, patch);
      return job;
    });
  });
}

/** The job with its full description, fetched from the portal the first time. */
export async function jobWithDescription(id: string): Promise<Job> {
  const job = jobIn(readDb(), id);
  if (!job) throw new NotFound(`Nie ma oferty o id "${id}".`);
  if (job.description) return job;
  let description: string;
  try {
    description = await jobDescription(job);
  } catch (e) {
    return { ...job, description: `(Nie udało się pobrać opisu: ${(e as Error).message}. Otwórz ${job.url})` };
  }
  return updateDb((db) => {
    const j = jobIn(db, id);
    if (!j) throw new NotFound(`Nie ma oferty o id "${id}".`);
    j.description = description;
    j.salaries = completeFromText(j.salaries, description);
    if (!j.contact) j.contact = contactInText(description);
    j.descriptionFetchedAt = new Date().toISOString();
    return j;
  });
}

export interface RatingInput {
  job_id: string;
  score: number;
  summary: string;
  strengths: string[];
  gaps: string[];
}

export function verdictOf(score: number): Verdict {
  return score >= 80 ? "strong" : score >= 65 ? "good" : score >= 45 ? "partial" : "weak";
}

export function rateJobs(ratings: RatingInput[]): Promise<Job[]> {
  const cvHash = readProfile().cv?.hash;
  return updateDb((db) =>
    ratings.map((r) => {
      const job = jobIn(db, r.job_id);
      if (!job) throw new NotFound(`Nie ma oferty o id "${r.job_id}".`);
      const score = Math.max(0, Math.min(100, Math.round(r.score)));
      const fit: Fit = {
        score,
        verdict: verdictOf(score),
        summary: r.summary.trim(),
        strengths: r.strengths.filter(Boolean),
        gaps: r.gaps.filter(Boolean),
        ratedAt: new Date().toISOString(),
        cvHash,
      };
      job.fit = fit;
      job.updatedAt = fit.ratedAt;
      return job;
    }),
  );
}

/** Stores what Claude found out about an employer; every offer from that company shows it. */
export function saveCompany(info: Omit<CompanyInfo, "researchedAt">): Promise<CompanyInfo> {
  const key = companyKey(info.name);
  if (!key) throw new Error("Podaj nazwę firmy.");
  return updateDb((db) => {
    const saved: CompanyInfo = { ...info, researchedAt: new Date().toISOString() };
    db.companies = { ...db.companies, [key]: saved };
    return saved;
  });
}

export interface EventInput {
  job_id: string;
  kind: Exclude<EventKind, "status">;
  /** When it happened (e-mail date), ISO. */
  at?: string;
  text: string;
  from?: string;
  subject?: string;
  /** Interview / task deadline (YYYY-MM-DD) for interview_invite and task. */
  date?: string;
  /** HH:MM, when the message gives the hour. */
  time?: string;
}

/** What an event plans: the interview or the task with its deadline. */
function eventStep(e: EventInput): NextStep | undefined {
  if (e.kind !== "interview_invite" && e.kind !== "task") return undefined;
  return cleanStep({ text: e.text, date: e.date, time: e.time, kind: e.kind === "task" ? "task" : "interview" });
}

/** The same message recorded before: from the mailbox and again from a screenshot, which may show no subject. */
function isRepeated(x: JobEvent, e: EventInput, at: string): boolean {
  if (x.kind !== e.kind) return false;
  const sameDay = x.at.slice(0, 10) === at.slice(0, 10);
  if (x.subject && e.subject && x.subject === e.subject && sameDay) return true;
  const sameTerm = !!e.date && x.date === e.date && (!e.time || x.time === e.time);
  if (e.kind === "interview_invite" && sameTerm) return true;
  return (!x.subject || !e.subject) && (sameTerm || (sameDay && fold(x.text) === fold(e.text)));
}

/** A message found late, older than what decided the application since: it belongs in the history, the card stays. */
function isOvertaken(e: EventInput, job: Job, at: string): boolean {
  const day = at.slice(0, 10);
  const later = (kinds: EventKind[]) => job.events?.some((x) => kinds.includes(x.kind) && x.at.slice(0, 10) > day);
  if (e.kind === "rejection") return !!later(["interview_invite", "task", "offer"]);
  if (job.status !== "closed" || (job.closedReason !== "rejected" && job.closedReason !== "accepted")) return false;
  const rejected = job.events?.findLast((x) => x.kind === "rejection")?.at ?? job.statusChangedAt;
  return rejected.slice(0, 10) > day;
}

/** What an event does to the card besides being recorded. */
function eventPatch(e: EventInput, job: Job): JobPatch {
  switch (e.kind) {
    case "sent":
      return job.status === "new" || job.status === "interesting" || job.status === "applying" ? { status: "applied", appliedAt: (e.at ?? "").slice(0, 10) || undefined } : {};
    case "interview_invite":
      return { status: job.status === "offer" ? undefined : "interview" };
    case "rejection":
      return { status: "closed", closedReason: "rejected", nextStep: null };
    case "offer":
      return { status: "offer", decideBy: e.date };
    default:
      return {};
  }
}

/**
 * Records what happened with applications (mostly e-mails Claude found) and moves the cards:
 * an invitation moves to Rozmowy with the date as the next step, a rejection closes, an offer moves to Oferta.
 */
export function logEvents(events: EventInput[], checkedUntil?: string, by: JobEvent["by"] = "claude"): Promise<Job[]> {
  return updateDb((db) => {
    const changed = events.map((e) => {
      const job = jobIn(db, e.job_id);
      if (!job) throw new NotFound(`Nie ma oferty o id "${e.job_id}".`);
      const at = e.at ? new Date(e.at).toISOString() : new Date().toISOString();
      if (job.events?.some((x) => isRepeated(x, e, at))) return job;
      const overtaken = isOvertaken(e, job, at);
      pushEvent(job, { at, kind: e.kind, text: e.text.trim(), by, from: e.from, subject: e.subject, ...(e.date && { date: e.date }), ...(e.time && { time: e.time }) });
      const patch = overtaken ? {} : eventPatch(e, job);
      // The person who wrote is the one to answer: remembered unless a contact is already there.
      if (!job.contact && (e.kind === "reply" || e.kind === "interview_invite" || e.kind === "task" || e.kind === "offer")) patch.contact = contactFrom(e.from);
      if (patch.status === undefined) delete patch.status;
      // The event itself tells the story; no separate "status changed" entry.
      const now = new Date().toISOString();
      applyPatch(job, patch, now, by, false, at < now ? at : now);
      const step = overtaken ? undefined : eventStep(e);
      if (step) addStep(job, step, now.slice(0, 10), true);
      if (e.kind === "rejection" && !overtaken) setSteps(job, []);
      return job;
    });
    if (checkedUntil) db.mailCheckedAt = new Date(checkedUntil).toISOString();
    return [...new Map(changed.map((j) => [j.id, j])).values()];
  });
}

/**
 * Everything an application needs in one go: tailored CV, cover letter, answers to the form's usual questions and a short
 * message to the recruiter. The card moves to "Aplikuję"; one still in the inbox stays there, as the user has not picked it.
 */
export function savePackage(jobId: string, docs: Partial<Record<"cv" | "letter" | "answers" | "message", string>>, language?: AppDoc["language"], variant?: string, keywords?: string[]): Promise<Job> {
  const cvHash = readProfile().cv?.hash;
  return updateDb((db) => {
    const job = jobIn(db, jobId);
    if (!job) throw new NotFound(`Nie ma oferty o id "${jobId}".`);
    const now = new Date().toISOString();
    for (const kind of ["cv", "letter", "answers", "message"] as const) {
      const text = docs[kind]?.trim();
      if (text) job.documents = { ...job.documents, [kind]: { markdown: text, updatedAt: now, language: language ?? job.documents?.[kind]?.language } };
    }
    if (keywords) job.keywords = [...new Set(keywords.map((k) => k.trim()).filter(Boolean))].slice(0, 25);
    if (docs.cv?.trim() && job.documents?.cv && cvHash) job.documents.cv.cvHash = cvHash;
    if (job.documents?.cv && variant?.trim()) job.documents.cv.variant = variant.trim();
    applyPatch(job, job.status === "interesting" ? { status: "applying" } : {}, now, "claude");
    return job;
  });
}

/**
 * Saves a tailored CV or cover letter (Markdown) on the offer; the board offers it as PDF and DOCX. `byClaude`: written
 * from the current CV, while the user's own edits do not bring an old one up to date.
 */
export function saveDocument(jobId: string, kind: DocKind, markdown: string, language?: AppDoc["language"], byClaude = false): Promise<Job> {
  const current = byClaude ? readProfile().cv?.hash : undefined;
  return updateDb((db) => {
    const job = jobIn(db, jobId);
    if (!job) throw new NotFound(`Nie ma oferty o id "${jobId}".`);
    const text = markdown.trim();
    const docs = { ...job.documents };
    const cvHash = kind === "cv" ? (current ?? docs.cv?.cvHash) : undefined;
    if (text) docs[kind] = { markdown: text, updatedAt: new Date().toISOString(), language: language ?? docs[kind]?.language, ...(docs[kind]?.variant && { variant: docs[kind].variant }), ...(cvHash && { cvHash }) };
    else delete docs[kind];
    job.documents = docs;
    job.updatedAt = new Date().toISOString();
    return job;
  });
}

/**
 * Checks the inbox against the current filters. Without `apply` it only lists what does not fit; with it, removes
 * those offers (untouched scan results, see inboxMismatches) as if they had been filtered out by the scan.
 */
export async function refilterInbox(apply: boolean): Promise<{ job: Job; reason: string }[]> {
  if (!apply) return inboxMismatches(Object.values(readDb().jobs), readProfile());
  const profile = readProfile();
  return updateDb((db) => {
    const found = inboxMismatches(Object.values(db.jobs), profile);
    for (const { job } of found) delete db.jobs[job.id];
    return found;
  });
}

/** Saves Claude's learning plan; items the user already ticked off stay ticked off. */
export function saveLearningPlan(items: Omit<LearningItem, "done">[], basedOn?: string): Promise<LearningPlan> {
  return updateDb((db) => {
    const done = new Set((db.learningPlan?.items ?? []).filter((i) => i.done).map((i) => fold(i.skill)));
    const plan: LearningPlan = {
      items: items.map((i) => ({ ...i, resources: i.resources ?? [], ...(done.has(fold(i.skill)) && { done: true }) })),
      createdAt: new Date().toISOString(),
      basedOn,
    };
    db.learningPlan = plan;
    return plan;
  });
}

/** The user ticks a skill of the learning plan off (or back on). */
export function setLearningDone(skill: string, done: boolean): Promise<LearningPlan> {
  return updateDb((db) => {
    const item = db.learningPlan?.items.find((i) => fold(i.skill) === fold(skill));
    if (!db.learningPlan || !item) throw new NotFound(`Nie ma „${skill}” w planie nauki.`);
    if (done) item.done = true;
    else delete item.done;
    return db.learningPlan;
  });
}
