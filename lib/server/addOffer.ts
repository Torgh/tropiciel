import { jobKey, seniorityFrom, workModeFrom } from "../jobs";
import { parseSalaryText } from "../salary";
import type { JobInput } from "../types";
import { addJobs } from "./ingest";
import { linkedInJobId, offerFromLink, searchLink, sourceOf } from "./sources";
import { readDb } from "./store";

export interface TypedOffer {
  title: string;
  company: string;
  location?: string;
  salary?: string;
  description?: string;
}

const LIMIT = 40_000;
const text = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/**
 * An offer the user adds on the board: read from its link, or typed in. The filters do not apply, as the user picked it.
 * Without an id the link could not be read, and `reason` says why.
 */
export async function addOffer(input: { url?: unknown; offer?: Partial<Record<keyof TypedOffer, unknown>> }): Promise<{ id?: string; reason?: string }> {
  const url = text(input.url, 2000);
  if (url && !/^https?:\/\//i.test(url)) throw new SyntaxError("Link musi zaczynać się od https://");
  const job = input.offer ? typed(input.offer, url) : undefined;
  if (job) return { id: await add(job) };
  if (!url) throw new SyntaxError("Podaj link albo stanowisko i firmę.");
  const read = await offerFromLink(url);
  return read.ok ? { id: await add(read.job) } : { reason: read.reason };
}

function typed(offer: Partial<Record<keyof TypedOffer, unknown>>, url: string): JobInput {
  const title = text(offer.title);
  const company = text(offer.company);
  if (!title || !company) throw new SyntaxError("Podaj stanowisko i firmę.");
  const location = text(offer.location);
  const salary = text(offer.salary) ? parseSalaryText(text(offer.salary)) : undefined;
  const liId = url ? linkedInJobId(url) : undefined;
  return {
    title,
    company,
    url: liId ? `https://www.linkedin.com/jobs/view/${liId}` : url || searchLink(title, company, "other"),
    source: url ? sourceOf(url) : "other",
    externalId: liId,
    location: location || undefined,
    workMode: workModeFrom(location),
    seniority: seniorityFrom(title),
    salaries: salary ? [salary] : [],
    description: text(offer.description, LIMIT) || undefined,
  };
}

/** The new card, or the one it was merged into. */
async function add(job: JobInput): Promise<string | undefined> {
  const { added } = await addJobs([job], { force: true });
  if (added[0]) return added[0].id;
  const jobs = Object.values(readDb().jobs);
  const key = jobKey(job.title, job.company);
  return (jobs.find((j) => j.links.some((l) => l.url === job.url)) ?? jobs.findLast((j) => jobKey(j.title, j.company) === key))?.id;
}
