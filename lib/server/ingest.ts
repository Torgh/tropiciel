import { careersApi, differentOffer, filterReason, fold, jobKey, NEARBY, reasonGroup, stackMatch, TITLE_MISMATCH } from "../jobs";
import { FALLBACK_RATES, isBrokenSalary, normalizeSalary } from "../salary";
import { SCANNABLE, type Db, type Job, type JobInput, type Profile, type ScanRecord, type ScanSourceResult, type SkippedOffer, type SourceId } from "../types";
import { checkOffers } from "./alive";
import { fetchJson } from "./http";
import { contactInText } from "./jobOps";
import { isSearchLink, SOURCE_IMPL } from "./sources";
import { newId, readDb, readProfile, readSkipped, updateDb, writeSkipped } from "./store";

let ratesCache: { day: string; rates: Record<string, number> } | undefined;

/** Average NBP rates (table A), cached for the day; the fallbacks if NBP is unreachable. */
export async function plnRates(): Promise<Record<string, number>> {
  const day = new Date().toISOString().slice(0, 10);
  if (ratesCache?.day === day) return ratesCache.rates;
  try {
    const [table] = await fetchJson<{ rates: { code: string; mid: number }[] }[]>(
      "https://api.nbp.pl/api/exchangerates/tables/A/?format=json",
    );
    const rates: Record<string, number> = { PLN: 1 };
    for (const r of table.rates) rates[r.code] = r.mid;
    ratesCache = { day, rates };
    return rates;
  } catch {
    return FALLBACK_RATES;
  }
}

function earliest(...dates: (string | undefined)[]): string | undefined {
  return dates.filter((d): d is string => !!d && !Number.isNaN(Date.parse(d))).sort()[0];
}

export interface IngestResult {
  added: Job[];
  merged: number;
  skipped: { title: string; company: string; reason: string; offer: JobInput }[];
}

const REAPPLY_DAYS = 90;

/** An application closed long ago: the same role published again is a new chance, on a new card. */
const canReapply = (job: Job, now: number) =>
  job.status === "closed" && !!job.appliedAt && job.closedReason !== "accepted" && now - Date.parse(job.statusChangedAt) > REAPPLY_DAYS * 86_400_000;

/** A card closed as expired (never applied to) comes back when the portal publishes the offer again. */
const isRepublished = (job: Job, input: JobInput) =>
  job.status === "closed" && job.closedReason === "expired" && !job.appliedAt && !!input.publishedAt && Date.parse(input.publishedAt) > Date.parse(job.statusChangedAt);

/** Keys are worked out anew: those saved by an earlier version may differ. */
const keyOf = (j: Job) => (j.demo ? j.key : jobKey(j.title, j.company));

/** The card of the same offer: the same link, else the same title and company unless it is clearly another job there. */
function findKnown(sameUrl: Job | undefined, sameKey: Job[], input: JobInput, salaries: Job["salaries"]): Job | undefined {
  if (sameUrl && !isSearchLink(input.url)) return sameUrl;
  // Portals word and price one offer differently, so only two offers of one portal are compared.
  const other = (j: Job) => j.links.some((l) => l.source === input.source) && differentOffer(j, { description: input.description, salaries });
  return sameKey.findLast((j) => !other(j));
}

/**
 * Puts offers on the board: new ones go to "Nowe", ones already there (from another portal or an
 * earlier scan) only gain the extra link and any data they were missing.
 */
export function ingest(db: Db, inputs: JobInput[], profile: Profile, rates: Record<string, number>, opts: { force?: boolean; keywords?: string[] } = {}): IngestResult {
  const now = new Date().toISOString();
  const byKey = new Map<string, Job[]>();
  for (const j of Object.values(db.jobs)) byKey.set(keyOf(j), [...(byKey.get(keyOf(j)) ?? []), j]);
  const byUrl = new Map(Object.values(db.jobs).flatMap((j) => j.links.map((l) => [l.url, j] as const)));
  const res: IngestResult = { added: [], merged: 0, skipped: [] };

  for (const input of inputs) {
    if (!input.title || !input.company || !input.url) continue;
    const key = jobKey(input.title, input.company);
    const salaries = (input.salaries ?? []).map((s) => normalizeSalary(s, rates));
    const known = findKnown(byUrl.get(input.url), byKey.get(key) ?? [], input, salaries);
    const previous = known && canReapply(known, Date.parse(now)) ? known : undefined;
    const existing = previous ? undefined : known;
    if (existing) {
      // A card added from a screenshot links to a search until the real offer link arrives.
      if (isSearchLink(existing.url) && !isSearchLink(input.url)) {
        existing.links = existing.links.filter((l) => l.url !== existing.url);
        existing.url = input.url;
        existing.source = input.source;
        existing.externalId ??= input.externalId;
      }
      if (!existing.links.some((l) => l.url === input.url || l.source === input.source)) existing.links.push({ source: input.source, url: input.url });
      if (!existing.description && input.description) {
        existing.description = input.description;
        existing.descriptionFetchedAt = now;
        existing.contact ??= contactInText(input.description);
      }
      if ((!existing.salaries.length || existing.salaries.some(isBrokenSalary)) && salaries.length) existing.salaries = salaries;
      if (!existing.skills.length && input.skills?.length) {
        existing.skills = input.skills;
        existing.stackMatch = stackMatch(existing.skills, profile);
      }
      existing.logo ??= input.logo;
      existing.location ??= input.location;
      existing.workMode ??= input.workMode;
      existing.seniority ??= input.seniority;
      existing.summary ??= input.summary;
      if (input.publishedAt && (!existing.publishedAt || input.publishedAt > existing.publishedAt)) {
        // Re-published (bumped) more than a day after the date we knew: count it.
        if (existing.publishedAt && Date.parse(input.publishedAt) - Date.parse(existing.publishedAt) > 86_400_000) {
          existing.refreshCount = (existing.refreshCount ?? 0) + 1;
        }
        existing.publishedAt = input.publishedAt;
      }
      const first = earliest(existing.firstPublishedAt, input.firstPublishedAt, input.publishedAt);
      if (first) existing.firstPublishedAt = first;
      existing.updatedAt = now;
      if (isRepublished(existing, input)) {
        existing.status = "new";
        existing.statusChangedAt = now;
        delete existing.closedReason;
        existing.expiresAt = input.expiresAt;
        existing.events = [...(existing.events ?? []), { at: now, kind: "status", text: "Wygasła → Nowe (wystawiona ponownie)", by: "app" }];
        res.added.push(existing);
        continue;
      }
      res.merged++;
      continue;
    }
    const reason = opts.force ? undefined : filterReason({ ...input, salaries }, profile, { keywords: opts.keywords });
    if (reason) {
      res.skipped.push({ title: input.title, company: input.company, reason, offer: input });
      continue;
    }
    const skills = [...new Set(input.skills ?? [])];
    const job: Job = {
      id: newId(),
      key,
      title: input.title,
      company: input.company,
      url: input.url,
      source: input.source,
      links: [{ source: input.source, url: input.url }],
      externalId: input.externalId,
      logo: input.logo,
      location: input.location,
      workMode: input.workMode,
      seniority: input.seniority,
      salaries,
      skills,
      niceSkills: input.niceSkills,
      summary: input.summary,
      description: input.description,
      descriptionFetchedAt: input.description ? now : undefined,
      contact: input.description ? contactInText(input.description) : undefined,
      publishedAt: input.publishedAt,
      firstPublishedAt: earliest(input.firstPublishedAt, input.publishedAt),
      expiresAt: input.expiresAt,
      abroad: input.abroad || undefined,
      foundAt: now,
      updatedAt: now,
      status: "new",
      statusChangedAt: now,
      previousId: previous?.id,
      events: previous && [{ at: now, kind: "note", text: `Ta rola była już na tablicy: aplikacja z ${previous.appliedAt}. Teraz jest wystawiona ponownie.`, by: "app" }],
      stackMatch: stackMatch(skills, profile),
    };
    db.jobs[job.id] = job;
    byKey.set(key, [...(byKey.get(key) ?? []), job]);
    byUrl.set(input.url, job);
    res.added.push(job);
  }
  return res;
}

export interface ScanOptions {
  sources?: SourceId[];
  keywords?: string[];
  /** Look back this many days instead of "since the last scan". */
  days?: number;
}

export interface ScanResult extends ScanRecord {
  newJobs: Job[];
  /** Distinct roles the filters turned away. */
  skipped: number;
  /** How many by reason ("umowa B2B": 9), the user's own city first, then the most common. */
  reasons: { reason: string; count: number }[];
}

function countReasons(skipped: IngestResult["skipped"]): ScanResult["reasons"] {
  const groups = new Map<string, Set<string>>();
  for (const s of skipped) {
    const g = reasonGroup(s.reason);
    groups.set(g, (groups.get(g) ?? new Set()).add(jobKey(s.title, s.company)));
  }
  return [...groups].map(([reason, keys]) => ({ reason, count: keys.size })).sort((a, b) => Number(b.reason === NEARBY) - Number(a.reason === NEARBY) || b.count - a.count);
}

const DAY = 86_400_000;
const cursorKey = (source: SourceId, keyword: string) => `${source}|${fold(keyword)}`;

/** Where one search starts: its own last success (with a day of overlap), or two weeks back the first time. */
export function searchSince(cursors: Db["scanCursors"], source: SourceId, keyword: string, now: number, days?: number): Date {
  if (days) return new Date(now - days * DAY);
  const last = cursors?.[cursorKey(source, keyword)];
  // Portals publish with a delay and re-dated offers are merged anyway, hence the overlap.
  return new Date(last ? Date.parse(last) - DAY : now - 14 * DAY);
}

const SKIPPED_DAYS = 30;
const SKIPPED_MAX = 600;

/** The filtered-out offers after a scan: one per role, the newest reason, the merely off-topic titles last. */
export function mergeSkipped(old: SkippedOffer[], fresh: IngestResult["skipped"], onBoard: Set<string>, now: number): SkippedOffer[] {
  const at = new Date(now).toISOString();
  const byKey = new Map(old.filter((s) => now - Date.parse(s.at) < SKIPPED_DAYS * DAY).map((s) => {
    const key = jobKey(s.offer.title, s.offer.company);
    return [key, { ...s, key }];
  }));
  for (const s of fresh) {
    const key = jobKey(s.title, s.company);
    const { description: _long, ...offer } = s.offer;
    byKey.set(key, { key, reason: s.reason, at, offer });
  }
  return [...byKey.values()]
    .filter((s) => !onBoard.has(s.key))
    .sort((a, b) => Number(a.reason === TITLE_MISMATCH) - Number(b.reason === TITLE_MISMATCH) || b.at.localeCompare(a.at))
    .slice(0, SKIPPED_MAX);
}

/** Puts offers the filters turned away on the board after all. */
export async function restoreSkipped(keys: string[]): Promise<Job[]> {
  const profile = readProfile();
  const rates = await plnRates();
  return updateDb((db) => {
    const all = readSkipped();
    const picked = all.filter((s) => keys.includes(s.key));
    const r = ingest(db, picked.map((s) => s.offer), profile, rates, { force: true });
    writeSkipped(all.filter((s) => !keys.includes(s.key)));
    return r.added;
  });
}

const MAX_DATED = 40;

/** Bulldogjob's list has no dates, its offer pages do: without them a new offer cannot be told from an old one. */
async function withDates(added: Job[]): Promise<Job[]> {
  const ids = added.filter((j) => !j.publishedAt && j.source === "bulldogjob").slice(0, MAX_DATED).map((j) => j.id);
  if (!ids.length) return added;
  try {
    await checkOffers(ids);
  } catch {
    return added; // The offers are saved; the morning check asks again.
  }
  const { jobs } = readDb();
  return added.map((j) => jobs[j.id] ?? j);
}

/** Searches every enabled portal for every keyword, then adds what is new since that search last succeeded. */
export async function scan(opts: ScanOptions = {}): Promise<ScanResult> {
  const profile = readProfile();
  const keywords = opts.keywords?.length ? opts.keywords : profile.keywords;
  if (!keywords.length) throw new Error("Brak fraz do wyszukania: dodaj je w Ustawieniach (np. „java”, „kotlin”).");
  const started = Date.now();
  const cursors = readDb().scanCursors;
  const sources = (opts.sources ?? SCANNABLE)
    .filter((s) => profile.sources[s] && SOURCE_IMPL[s])
    .filter((s) => s !== "careers" || profile.targetCompanies?.some((t) => careersApi(t.careersUrl)));
  if (!sources.length) throw new Error("Żaden z wybranych portali nie jest skanowany automatycznie (albo jest wyłączony w Ustawieniach).");
  const rates = await plnRates();

  const perSource = await Promise.all(
    sources.map(async (id) => {
      const found: JobInput[] = [];
      const errors: string[] = [];
      const done: { key: string; since: Date }[] = [];
      const impl = SOURCE_IMPL[id]!;
      const warn = (m: string) => void errors.push(m);
      for (const kw of impl.once ? ["*"] : keywords) {
        const since = searchSince(cursors, id, kw, started, opts.days);
        try {
          found.push(...(await impl.search(kw, { since, profile, warn })));
          done.push({ key: cursorKey(id, kw), since });
        } catch (e) {
          errors.push(`${kw}: ${(e as Error).message}`);
          if (/HTTP 429/.test((e as Error).message)) break;
        }
      }
      return { id, found, done, error: errors.join("; ") || undefined };
    }),
  );

  const result = await updateDb((db) => {
    const results: ScanSourceResult[] = [];
    const newJobs: Job[] = [];
    const skipped: IngestResult["skipped"] = [];
    for (const s of perSource) {
      const r = ingest(db, s.found, profile, rates, { keywords });
      newJobs.push(...r.added);
      // A career page lists every job of the company: its other trades are not worth reviewing.
      skipped.push(...(s.id === "careers" ? r.skipped.filter((x) => x.reason !== TITLE_MISMATCH) : r.skipped));
      // Only a search that succeeded moves its own starting point, and never over a gap it did not cover.
      for (const { key, since } of s.done) {
        const last = db.scanCursors?.[key];
        if (!last || since.getTime() <= Date.parse(last)) db.scanCursors = { ...db.scanCursors, [key]: new Date(started).toISOString() };
      }
      results.push({ source: s.id, found: s.found.length, added: r.added.length, error: s.error });
    }
    // Offers turned away earlier get another chance: the filters may have changed since.
    const old = readSkipped();
    const again = ingest(db, old.filter((o) => sources.includes(o.offer.source)).map((o) => o.offer), profile, rates, { keywords: profile.keywords });
    newJobs.push(...again.added);
    writeSkipped(mergeSkipped(old, skipped, new Set(Object.values(db.jobs).map(keyOf)), started));
    const since = new Date(Math.min(started, ...perSource.flatMap((s) => s.done.map((d) => d.since.getTime()))));
    const reasons = countReasons(skipped);
    const nearby = reasons.find((r) => r.reason === NEARBY)?.count;
    const record: ScanRecord = { at: new Date().toISOString(), since: since.toISOString(), results, added: newJobs.length, ...(nearby && { nearby }) };
    db.scans = [...db.scans, record].slice(-50);
    return { ...record, newJobs, skipped: new Set(skipped.map((s) => jobKey(s.title, s.company))).size, reasons };
  });
  return { ...result, newJobs: await withDates(result.newJobs) };
}

export async function addJobs(inputs: JobInput[], opts: { force?: boolean } = {}): Promise<IngestResult> {
  const profile = readProfile();
  const rates = await plnRates();
  return updateDb((db) => ingest(db, inputs, profile, rates, opts));
}
