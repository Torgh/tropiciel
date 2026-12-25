import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PROFILE, type Profile } from "../types";
import { restoreSkipped, scan } from "./ingest";
import { contactFrom, logEvents, patchJobs, saveDocument, savePackage } from "./jobOps";
import { careersOffers, careersPlace, mapJustJoin } from "./sources";
import { readDb, readSkipped, updateProfile } from "./store";

/** The scan against made-up portals, on a data folder of its own. */
const before = process.env.TROPICIEL_HOME;
let home: string;

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-20T12:00:00Z");
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();

interface Fake {
  slug: string;
  title: string;
  company?: string;
  at: string;
  type?: string;
}
let jjit: Fake[] = [];
let nofluffDown = false;
let requests: string[] = [];

const jjitOffer = (o: Fake) => ({
  slug: o.slug,
  title: o.title,
  companyName: o.company ?? "Acme",
  city: "Warszawa",
  workplaceType: "remote",
  experienceLevel: "senior",
  publishedAt: o.at,
  employmentTypes: [{ from: 25000, to: 30000, currency: "PLN", type: o.type ?? "permanent" }],
});

const setProfile = (p: Partial<Profile>) => updateProfile((x) => void Object.assign(x, p));

beforeEach(async () => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-scan-"));
  process.env.TROPICIEL_HOME = home;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  jjit = [];
  nofluffDown = false;
  requests = [];
  vi.stubGlobal("fetch", async (input: string) => {
    const url = new URL(input);
    requests.push(input);
    if (url.host === "justjoin.it") {
      const from = Number(url.searchParams.get("from"));
      return Response.json({ data: jjit.slice(from, from + 10).map(jjitOffer) });
    }
    if (url.host === "nofluffjobs.com") return nofluffDown ? new Response("", { status: 503 }) : Response.json({ postings: [] });
    if (url.host === "boards-api.greenhouse.io") {
      return Response.json({
        jobs: [
          { id: 1, title: "Engineering Manager", absolute_url: "https://gh/1", location: { name: "Remote, Poland" }, content: "&lt;p&gt;Lead a team&lt;/p&gt;" },
          { id: 2, title: "Engineering Manager, US", absolute_url: "https://gh/2", location: { name: "Remote, United States" } },
          { id: 3, title: "Accountant", absolute_url: "https://gh/3", location: { name: "Wrocław" } },
        ],
      });
    }
    return new Response("", { status: 404 });
  });
  await setProfile({
    keywords: ["engineering manager"],
    contracts: ["uop"],
    seniority: ["senior", "lead"],
    sources: { ...DEFAULT_PROFILE.sources, bulldogjob: false },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fs.rmSync(home, { recursive: true, force: true });
});
afterAll(() => {
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
});

describe("scan", () => {
  it("fills in the dates Bulldogjob's list does not have", async () => {
    vi.stubGlobal("setTimeout", (fn: () => void) => (queueMicrotask(fn), 0));
    const page = (props: object) => new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: props } })}</script>`);
    vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/s/skills,")) return page({ jobs: [{ id: "7-em", position: "Engineering Manager", company: { name: "Dog" }, remote: true }] });
      if (url.includes("bulldogjob.pl")) return init?.method === "HEAD" ? new Response(null) : page({ data: { job: { state: "published", publishedAt: iso(6) } } });
      return new Response("", { status: 404 });
    });
    await setProfile({ sources: { ...DEFAULT_PROFILE.sources, bulldogjob: true } });
    const r = await scan({ sources: ["bulldogjob"] });
    expect(r.newJobs.map((j) => [j.title, j.publishedAt])).toEqual([["Engineering Manager", iso(6)]]);
  });

  it("reads past the first 200 results", async () => {
    vi.stubGlobal("setTimeout", (fn: () => void) => (queueMicrotask(fn), 0));
    jjit = Array.from({ length: 230 }, (_, i) => ({ slug: `n${i}`, title: "Data Engineer", at: iso(0.5) }));
    jjit.push({ slug: "deep", title: "Engineering Manager", at: iso(1) });
    const r = await scan({ sources: ["justjoin"] });
    expect(r.newJobs.map((j) => j.externalId)).toEqual(["deep"]);
  });

  it("continues each portal from its own last success", async () => {
    nofluffDown = true;
    const first = await scan();
    expect(first.results.find((r) => r.source === "nofluff")?.error).toMatch(/503/);
    expect(Object.keys(readDb().scanCursors!)).toEqual(["justjoin|engineering manager"]);

    // Two days later the portal that failed is still searched two weeks back, the other from its last success.
    vi.setSystemTime(NOW + 2 * DAY);
    nofluffDown = false;
    jjit = [
      { slug: "fresh", title: "Engineering Manager", company: "A", at: iso(0) },
      { slug: "old", title: "Engineering Manager", company: "B", at: iso(5) },
    ];
    const second = await scan();
    expect(second.since).toBe(iso(12));
    expect(second.newJobs.map((j) => j.externalId)).toEqual(["fresh"]);
    expect(readDb().scanCursors!["nofluff|engineering manager"]).toBe(new Date(NOW + 2 * DAY).toISOString());

    // A phrase added later starts two weeks back on its own.
    await setProfile({ keywords: ["engineering manager", "head of engineering"] });
    jjit = [{ slug: "head", title: "Head of Engineering", at: iso(5) }];
    expect((await scan({ sources: ["justjoin"] })).newJobs.map((j) => j.externalId)).toEqual(["head"]);
  });

  it("does not count a scan of nothing, or a short look back, as progress", async () => {
    await expect(scan({ sources: ["pracuj"] })).rejects.toThrow(/nie jest skanowany/);
    expect(readDb().scans).toHaveLength(0);
    await scan({ sources: ["justjoin"] });
    vi.setSystemTime(NOW + 10 * DAY);
    await scan({ sources: ["justjoin"], days: 1 });
    expect(readDb().scanCursors!["justjoin|engineering manager"]).toBe(new Date(NOW).toISOString());
  });

  it("keeps the filtered-out offers with reasons, restores one, and retries them when the filters change", async () => {
    jjit = [
      { slug: "b1", title: "Engineering Manager", company: "B2B One", at: iso(1), type: "b2b" },
      { slug: "b2", title: "Engineering Manager", company: "B2B Two", at: iso(1), type: "b2b" },
      { slug: "x", title: "Data Engineer", at: iso(1) },
    ];
    const r = await scan({ sources: ["justjoin"] });
    expect(r).toMatchObject({ added: 0, skipped: 3, reasons: [{ reason: "umowa B2B", count: 2 }, { reason: "tytuł nie pasuje do fraz", count: 1 }] });
    const list = readSkipped();
    expect(list.map((s) => s.reason)).toEqual(["umowa B2B", "umowa B2B", "tytuł nie pasuje do fraz"]);

    expect((await restoreSkipped([list.find((s) => s.offer.company === "B2B One")!.key])).map((j) => j.company)).toEqual(["B2B One"]);
    expect(readSkipped()).toHaveLength(2);

    await setProfile({ contracts: ["uop", "b2b"] });
    jjit = [];
    expect((await scan({ sources: ["justjoin"] })).newJobs.map((j) => j.company)).toEqual(["B2B Two"]);
    expect(readSkipped().map((s) => s.offer.title)).toEqual(["Data Engineer"]);
  });

  it("brings an expired offer back when it is published again, but not a declined one", async () => {
    jjit = [
      { slug: "e", title: "Engineering Manager", company: "Expired", at: iso(3) },
      { slug: "d", title: "Engineering Manager", company: "Declined", at: iso(3) },
    ];
    const { newJobs } = await scan({ sources: ["justjoin"] });
    const id = (c: string) => newJobs.find((j) => j.company === c)!.id;
    await patchJobs([id("Expired")], { status: "closed", closedReason: "expired" });
    await patchJobs([id("Declined")], { status: "closed", closedReason: "not_for_me", dismissReason: "pay" });
    vi.setSystemTime(NOW + 5 * DAY);
    jjit = jjit.map((o) => ({ ...o, at: new Date(NOW + 4 * DAY).toISOString() }));
    const again = await scan({ sources: ["justjoin"] });
    expect(again.newJobs.map((j) => j.company)).toEqual(["Expired"]);
    expect(readDb().jobs[id("Expired")].status).toBe("new");
    expect(readDb().jobs[id("Declined")]).toMatchObject({ status: "closed", dismissReason: "pay" });
  });

  it("gives a role applied to long ago a new card and keeps the old one", async () => {
    jjit = [{ slug: "r", title: "Engineering Manager", at: iso(1) }];
    const [old] = (await scan({ sources: ["justjoin"] })).newJobs;
    await patchJobs([old.id], { status: "applied" });
    await patchJobs([old.id], { status: "closed", closedReason: "rejected" });
    vi.setSystemTime(NOW + 100 * DAY);
    jjit = [{ slug: "r2", title: "Engineering Manager", at: new Date(NOW + 99 * DAY).toISOString() }];
    const { newJobs } = await scan({ sources: ["justjoin"] });
    expect(newJobs).toEqual([expect.objectContaining({ status: "new", previousId: old.id })]);
    expect(readDb().jobs[old.id]).toMatchObject({ status: "closed", closedReason: "rejected" });
    // Seen once more, it merges into the new card.
    expect((await scan({ sources: ["justjoin"] })).added).toBe(0);
  });

  it("reads the target companies' career pages once per scan and only asks known systems", async () => {
    await setProfile({
      keywords: ["engineering manager", "head of engineering"],
      targetCompanies: [
        { name: "Acme", careersUrl: "https://job-boards.greenhouse.io/acme" },
        { name: "Other", careersUrl: "https://other.example/kariera" },
      ],
    });
    const r = await scan({ sources: ["careers"] });
    expect(r.newJobs).toEqual([expect.objectContaining({ title: "Engineering Manager", company: "Acme", source: "careers", workMode: "remote", description: "Lead a team" })]);
    expect(requests.filter((u) => u.includes("greenhouse"))).toHaveLength(1);
    expect(requests.some((u) => u.includes("other.example"))).toBe(false);
    // The company's other trades are not listed for review.
    expect(readSkipped().map((s) => s.offer.title)).toEqual(["Engineering Manager, US"]);
    expect(await careersOffers({ name: "Other", careersUrl: "https://other.example/kariera" })).toEqual([]);
  });
});

describe("offer places", () => {
  it("trusts a Polish city over a head office's coordinates", () => {
    const base = { slug: "s", title: "EM", companyName: "Distribusion", workplaceType: "remote" };
    expect(mapJustJoin({ ...base, city: "Szczecin", latitude: 52.52, longitude: 13.4 }).abroad).toBe(false);
    expect(mapJustJoin({ ...base, city: "Berlin", latitude: 52.52, longitude: 13.4 }).abroad).toBe(true);
  });

  it("reads career page locations", () => {
    for (const p of ["Remote, Poland", "Wrocław", "Remote - European Union", "Remote", "Kraków, PL", undefined]) expect(careersPlace(p).abroad, p).toBe(false);
    for (const p of ["Remote, United States", "London", "Remote - Germany"]) expect(careersPlace(p).abroad, p).toBe(true);
  });
});

describe("an application's record", () => {
  const add = async () => {
    jjit = [{ slug: "a", title: "Engineering Manager", at: iso(1) }];
    return (await scan({ sources: ["justjoin"] })).newJobs[0].id;
  };

  it("saves a package, then freezes what was sent", async () => {
    const id = await add();
    await patchJobs([id], { status: "interesting" });
    expect(await savePackage(id, { cv: "# V1", answers: "## Dlaczego my?" }, "pl")).toMatchObject({ status: "applying" });
    await patchJobs([id], { status: "applied", channel: "referral" });
    await saveDocument(id, "cv", "# V2");
    const job = readDb().jobs[id];
    expect(job.sent?.documents.cv?.markdown).toBe("# V1");
    expect(job.sent?.documents.answers).toBeDefined();
    expect(job.documents?.cv?.markdown).toBe("# V2");
    expect(job.channel).toBe("referral");
  });

  it("remembers who wrote and the hour of the interview", async () => {
    const id = await add();
    await logEvents([{ job_id: id, kind: "interview_invite", text: "Rozmowa", date: "2026-12-28", time: "14:30", from: "Anna Nowak <anna@acme.pl>" }]);
    expect(readDb().jobs[id]).toMatchObject({ contact: { name: "Anna Nowak", email: "anna@acme.pl" }, nextStep: { date: "2026-12-28", time: "14:30" } });
    await patchJobs([id], { contact: { phone: "600 100 200", name: "" } });
    expect(readDb().jobs[id].contact).toEqual({ email: "anna@acme.pl", phone: "600 100 200" });
    await patchJobs([id], { nextStep: { text: "Rozmowa", date: "2026-12-28", time: "99:99" }, contact: null });
    expect(readDb().jobs[id].nextStep).toEqual({ text: "Rozmowa", date: "2026-12-28", kind: "interview" });
    expect(readDb().jobs[id].contact).toBeUndefined();
  });

  it("takes no contact from automatic senders", () => {
    expect(contactFrom("Acme <no-reply@acme.pl>")).toBeUndefined();
    expect(contactFrom("Acme Hiring <x123@us.greenhouse-mail.io>")).toBeUndefined();
    expect(contactFrom("jan@acme.pl")).toEqual({ email: "jan@acme.pl" });
    expect(contactFrom(undefined)).toBeUndefined();
  });

  it("forgets why an offer was turned down once it is back", async () => {
    const id = await add();
    await patchJobs([id], { status: "closed", closedReason: "not_for_me", dismissReason: "stack" });
    await patchJobs([id], { status: "interesting" });
    expect(readDb().jobs[id].dismissReason).toBeUndefined();
  });
});
