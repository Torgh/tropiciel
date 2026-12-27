import { SOURCE_LABEL, type Job, type SourceId } from "../types";
import { pause } from "./http";
import { applyPatch } from "./jobOps";
import { offerState, type OfferState } from "./sources";
import { jobIn, readDb, updateDb } from "./store";

const BEFORE_SENDING = new Set(["new", "interesting", "applying"]);
const MAX_CHECKS = 80;
const FRESH_MS = 12 * 3_600_000;

export interface AliveResult {
  checked: number;
  /** Taken down by the portal: new ones are closed, picked ones are marked as expired for the user to decide. */
  gone: Job[];
  errors: string[];
}

/**
 * Asks the portals whether the offers not applied to yet are still up, and fills in missing dates. An offer listed on
 * several portals is gone only when none of them has it. `ids` limits it to some cards; those checked lately are skipped.
 */
export async function checkOffers(ids?: string[], now = Date.now()): Promise<AliveResult> {
  const jobs = Object.values(readDb().jobs)
    .filter((j) => !j.demo && BEFORE_SENDING.has(j.status) && (!ids || ids.includes(j.id)))
    .filter((j) => !j.aliveAt || now - Date.parse(j.aliveAt) > FRESH_MS)
    // Picked offers first, then the longest unchecked.
    .sort((a, b) => Number(a.status === "new") - Number(b.status === "new") || (a.aliveAt ?? "").localeCompare(b.aliveAt ?? ""))
    .slice(0, MAX_CHECKS);
  const states = new Map<string, OfferState[]>();
  const unsure = new Set<string>();
  const errors: string[] = [];

  // One portal at a time each, all portals at once.
  const bySource = new Map<SourceId, { id: string; url: string }[]>();
  for (const j of jobs) for (const l of j.links) bySource.set(l.source, [...(bySource.get(l.source) ?? []), { id: j.id, url: l.url }]);
  await Promise.all(
    [...bySource].map(async ([source, list]) => {
      for (const { id, url } of list) {
        try {
          const s = await offerState(source, url);
          if (!s) {
            unsure.add(id);
            continue;
          }
          states.set(id, [...(states.get(id) ?? []), s]);
          await pause(source === "bulldogjob" ? 700 : 200);
        } catch (e) {
          unsure.add(id);
          errors.push(`${SOURCE_LABEL[source]}: ${(e as Error).message}`);
          if (/HTTP (403|429)/.test((e as Error).message)) {
            for (const rest of list) unsure.add(rest.id);
            break;
          }
        }
      }
    }),
  );

  const at = new Date(now).toISOString();
  const gone = await updateDb((db) => {
    const out: Job[] = [];
    for (const [id, list] of states) {
      const job = jobIn(db, id);
      if (!job || !BEFORE_SENDING.has(job.status)) continue;
      const live = list.filter((s) => s.live);
      if (live.length) {
        job.aliveAt = at;
        const expires = live.map((s) => s.expiresAt).filter(Boolean).sort().at(-1);
        if (expires) job.expiresAt = expires;
        else if (job.expiresAt && Date.parse(job.expiresAt) < now) delete job.expiresAt;
        const published = live.map((s) => s.publishedAt).filter(Boolean).sort()[0];
        job.publishedAt ??= published;
        job.firstPublishedAt ??= published;
      } else if (!unsure.has(id)) {
        job.aliveAt = at;
        if (!job.expiresAt || Date.parse(job.expiresAt) > now) job.expiresAt = at;
        if (job.status === "new") applyPatch(job, { status: "closed", closedReason: "expired" }, at);
        out.push(job);
      }
    }
    return out;
  });
  return { checked: states.size, gone, errors: [...new Set(errors)] };
}
