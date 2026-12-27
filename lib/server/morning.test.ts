import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { digest, runProblems } from "../digest";
import { computeFunnel } from "../insights";
import type { CvInfo, Job, SourceId } from "../types";
import { checkOffers } from "./alive";
import { rateJobs, savePackage } from "./jobOps";
import { claudePrompt, claudeWork, MORNING_TOOLS, morning } from "./morning";
import { readDb, updateDb, updateProfile } from "./store";

const before = process.env.TROPICIEL_HOME;
let home: string;
const NOW = Date.parse("2026-12-20T12:00:00Z");
const DAY = 86_400_000;
const iso = (d: number) => new Date(NOW - d * DAY).toISOString();
let answer: (url: string, init?: RequestInit) => Response = () => new Response("", { status: 404 });
let asked: string[] = [];

const card = (id: string, source: SourceId, over: Partial<Job> = {}): Job => {
  const url = { justjoin: `https://justjoin.it/job-offer/${id}`, nofluff: `https://nofluffjobs.com/pl/job/${id}`, bulldogjob: `https://bulldogjob.pl/companies/jobs/${id}` }[source as string] ?? `https://example.com/${id}`;
  return { id, key: id, title: "Engineering Manager", company: id, url, source, links: [{ source, url }], salaries: [], skills: [], foundAt: iso(1), updatedAt: iso(1), status: "new", statusChangedAt: iso(1), ...over };
};
const board = (...jobs: Job[]) => updateDb((db) => void (db.jobs = Object.fromEntries(jobs.map((j) => [j.id, j]))));
const cv: CvInfo = { fileName: "cv.pdf", uploadedAt: iso(1), hash: "h", text: "cv" };

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-morning-"));
  process.env.TROPICIEL_HOME = home;
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  asked = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    asked.push(url);
    return answer(url, init);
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

const bulldogPage = (job: object) => new Response(`<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { data: { job } } } })}</script>`);

describe("checkOffers", () => {
  it("closes removed new offers, marks removed picked ones, and fills in dates", async () => {
    await board(
      card("live", "justjoin"),
      card("dead", "justjoin", { expiresAt: iso(-20) }),
      card("picked", "nofluff", { status: "interesting" }),
      card("dog", "bulldogjob"),
      card("dogGone", "bulldogjob"),
      card("sent", "justjoin", { status: "applied" }),
      card("li", "linkedin"),
    );
    answer = (url, init) => {
      if (url.endsWith("/offers/live")) return Response.json({ isActive: true, expiredAt: iso(-10), publishedAt: iso(2) });
      if (url.endsWith("/offers/dead")) return Response.json({ isActive: false, expiredAt: iso(1) });
      if (url.endsWith("/posting/picked")) return Response.json({ status: "EXPIRED" });
      if (url.endsWith("dogGone")) return new Response(null, { status: 302, headers: { location: "https://bulldogjob.pl/companies/jobs" } });
      return init?.method === "HEAD" ? new Response(null) : bulldogPage({ state: "published", endsAt: "2027-02-12T23:59:59+01:00", publishedAt: iso(6) });
    };
    const r = await checkOffers();
    expect(r).toMatchObject({ checked: 5, errors: [] });
    expect(r.gone.map((j) => j.id).sort()).toEqual(["dead", "dogGone", "picked"]);
    const j = readDb().jobs;
    expect(j.live.expiresAt).toBe(iso(-10));
    expect(j.dead).toMatchObject({ status: "closed", closedReason: "expired" });
    expect(j.picked).toMatchObject({ status: "interesting", expiresAt: iso(0) });
    expect(j.dog).toMatchObject({ expiresAt: "2027-02-12T22:59:59.000Z", publishedAt: iso(6) });
    expect(asked.some((u) => /linkedin|sent/.test(u))).toBe(false);
    // Checked a moment ago: not asked again.
    asked = [];
    await checkOffers();
    expect(asked).toEqual([]);
  });

  it("asks Bulldogjob only at its own address", async () => {
    await board(
      card("local", "bulldogjob", { url: "http://192.168.1.1/companies/jobs", links: [{ source: "bulldogjob", url: "http://192.168.1.1/companies/jobs" }] }),
      card("away", "bulldogjob"),
      card("twice", "bulldogjob"),
      card("moved", "bulldogjob"),
    );
    const to = (location: string) => new Response(null, { status: 302, headers: { location } });
    answer = (url, init) => {
      if (url.endsWith("away")) return to("http://192.168.1.1/companies/jobs");
      if (url.endsWith("twice")) return init?.method === "HEAD" ? new Response(null) : to("http://192.168.1.1/");
      if (url.endsWith("moved")) return to("/companies/jobs/moved-em");
      return bulldogPage({ state: "archived" });
    };
    const r = await checkOffers();
    expect(asked.every((u) => u.startsWith("https://bulldogjob.pl/"))).toBe(true);
    expect(r.errors).toEqual([]);
    expect(r.gone.map((j) => j.id)).toEqual(["moved"]);
  });

  it("does not call an offer gone when the portal refuses, changes its page, or another portal still has it", async () => {
    const two = card("two", "justjoin");
    two.links.push({ source: "nofluff", url: "https://nofluffjobs.com/pl/job/two" });
    await board(card("dog", "bulldogjob"), card("refused", "nofluff"), two);
    answer = (url, init) => {
      if (url.includes("bulldog")) return init?.method === "HEAD" ? new Response(null) : new Response("<html>nowy wygląd</html>");
      if (url.endsWith("refused")) return new Response("", { status: 500 });
      return url.includes("justjoin") ? Response.json({ isActive: false }) : Response.json({ status: "PUBLISHED" });
    };
    const r = await checkOffers();
    expect(r.gone).toEqual([]);
    expect(r.errors).toHaveLength(1);
    expect(Object.values(readDb().jobs).every((j) => j.status === "new")).toBe(true);
  });
});

describe("the morning run", () => {
  const good = { score: 82, verdict: "strong" as const, summary: "", strengths: [], gaps: [], ratedAt: "" };

  it("gives Claude work only when turned on, with a CV, and when there is something to do", () => {
    const jobs = [card("a", "justjoin"), card("b", "justjoin", { status: "interesting", fit: good })];
    expect(claudeWork(jobs, { cv }, NOW)).toBeUndefined();
    expect(claudeWork(jobs, { morning: { claude: true } }, NOW)).toBeUndefined();
    expect(claudeWork(jobs, { cv, morning: { claude: true } }, NOW)).toEqual({ rate: ["a"], packages: 3, queued: ["b"] });
    expect(claudeWork([card("w", "justjoin", { fit: { ...good, score: 30 } })], { cv, morning: { claude: true } }, NOW)).toBeUndefined();
    expect(claudePrompt({ rate: ["a"], packages: 0, queued: [] })).not.toMatch(/save_application_package/);
  });

  it("lets the unattended run use only tools that stay on the board", () => {
    expect(MORNING_TOOLS).toEqual(["mcp__tropiciel__get_profile", "mcp__tropiciel__get_job", "mcp__tropiciel__rate_jobs", "mcp__tropiciel__save_application_package"]);
  });

  it("rates, prepares a package without picking the offer for the user, and reports", async () => {
    await updateProfile((p) => void Object.assign(p, { cv, morning: { claude: true }, keywords: ["engineering manager"], sources: { ...p.sources, bulldogjob: false } }));
    await board(card("a", "other"));
    answer = (url) => (url.includes("nofluff") ? new Response("", { status: 503 }) : Response.json({ data: [] }));
    const r = await morning(undefined, async (prompt) => {
      expect(prompt).toContain(": a.");
      await rateJobs([{ job_id: "a", score: 82, summary: "", strengths: [], gaps: [] }]);
      await savePackage("a", { cv: "# CV", message: "Dzień dobry" }, "pl", "nacisk na ludzi");
      return "ok";
    });
    expect(r.errors).toEqual([]);
    expect(readDb().jobs.a).toMatchObject({ status: "new", documents: { message: { markdown: "Dzień dobry" }, cv: { variant: "nacisk na ludzi" } } });
    expect(r.note?.title).toBe("Tropiciel: oferty z oceną 70+: 1");
    expect(r.note?.lines.join()).toMatch(/Problem: nofluff: .*503/);
  });

  it("says so when the scan or Claude failed", async () => {
    await updateProfile((p) => void Object.assign(p, { cv, morning: { claude: true } }));
    await board(card("a", "other"));
    const r = await morning(undefined, async () => "zaloguj się");
    expect(r.errors).toEqual([expect.stringMatching(/^Skan: Brak fraz/), expect.stringMatching(/nie zapisał żadnej oceny/)]);
    expect(readDb().morning?.errors).toHaveLength(2);
  });
});

describe("what the user is told", () => {
  it("is silent when there is nothing to do", () => {
    expect(digest([], [], 0, [], NOW)).toBeUndefined();
    expect(digest([card("a", "justjoin", { status: "interesting" })], [], 2, [], NOW)).toEqual({ title: "Tropiciel: plan na dziś", lines: ["Nowe dziś: 2, w Skrzynce 0", "Do wysłania: 1 (z gotowym CV: 0)"] });
  });

  it("speaks up later in the day only about a fresh good offer", () => {
    const hot = card("Acme", "justjoin", { fit: { score: 82, verdict: "strong", summary: "", strengths: [], gaps: [], ratedAt: iso(0) } });
    expect(digest([hot], [], 1, ["x"], NOW, { later: true })).toBeUndefined();
    expect(digest([hot], [], 1, [], NOW, { later: true, hot: [hot] })).toEqual({ title: "Tropiciel: świeża dobra oferta", lines: ["82 · Engineering Manager, Acme"] });
  });

  it("shows scan errors until a later scan works, and a schedule that stopped", () => {
    const scan = (at: string, error?: string) => ({ at, since: at, added: 0, results: [{ source: "nofluff" as const, found: 0, added: 0, error }] });
    expect(runProblems(scan(iso(0), "HTTP 503"), undefined, NOW)).toEqual(["No Fluff Jobs: HTTP 503"]);
    expect(runProblems(scan(iso(0)), { at: iso(1), errors: ["Skan: brak sieci"] }, NOW)).toEqual([]);
    expect(runProblems(scan(iso(1)), { at: iso(0), errors: ["Skan: brak sieci"] }, NOW)).toEqual(["Skan: brak sieci"]);
    expect(runProblems(scan(iso(3)), { at: iso(3.1), errors: [] }, NOW)).toEqual(["Automatyczny skan nie działał od 3 dni"]);
    expect(runProblems(scan(iso(3)), undefined, NOW)).toEqual([]);
  });

  it("compares the answers per version of the CV that was sent", () => {
    const doc = (variant?: string) => ({ at: iso(5), documents: { cv: { markdown: "", updatedAt: "", variant } } });
    const jobs = [
      card("1", "justjoin", { status: "interview", appliedAt: "2026-12-10", sent: doc("nacisk na ludzi") }),
      card("2", "justjoin", { status: "applied", appliedAt: "2026-12-10", sent: doc("nacisk na ludzi") }),
      card("3", "justjoin", { status: "applied", appliedAt: "2026-12-10" }),
    ];
    expect(computeFunnel(jobs, NOW).cvs).toEqual([
      { variant: "nacisk na ludzi", applied: 2, answered: 1, interviews: 1 },
      { variant: "Bez dopasowanego CV", applied: 1, answered: 0, interviews: 0 },
    ]);
  });
});
