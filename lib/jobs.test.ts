import { describe, expect, it } from "vitest";
import { careersApi, compareJobs, filterReason, hotOffers, inboxMismatches, jobKey, matchesKeywords, reasonGroup, sameCompany, sendQueue, seniorityFrom, stackMatch, staleness, targetsToCheck, todos, workModeFrom } from "./jobs";
import { DEFAULT_PROFILE, type Job, type Profile } from "./types";

const profile: Profile = { ...DEFAULT_PROFILE, locations: ["Kraków"], excludeKeywords: ["php"], minMonthlyPln: 20000 };

const job = (over: Partial<Job>): Job => ({
  id: "a",
  key: "k",
  title: "Dev",
  company: "X",
  url: "u",
  source: "justjoin",
  links: [],
  salaries: [],
  skills: [],
  foundAt: "2026-11-01T00:00:00Z",
  updatedAt: "2026-11-01T00:00:00Z",
  status: "new",
  statusChangedAt: "2026-11-01T00:00:00Z",
  ...over,
});

describe("jobKey", () => {
  it("merges the same offer from different portals", () => {
    expect(jobKey("Senior Java Developer (m/f/d)", "Allegro sp. z o.o.")).toBe(jobKey("Senior Java Developer", "ALLEGRO"));
    expect(jobKey("Senior Java Developer", "Allegro")).not.toBe(jobKey("Java Developer", "Allegro"));
  });

  it("leaves out a city at the end of the title, and nothing else", () => {
    const key = jobKey("Java Developer", "Acme");
    for (const t of ["Java Developer - Wrocław", "Java Developer (Kraków, hybrydowo)", "Java Developer | Warsaw", "Java Developer, Gdańsk/Gdynia"]) expect(jobKey(t, "Acme"), t).toBe(key);
    for (const t of ["Java Developer - Kafka", "Java Developer (AWS)", "Java Developer, Platform Team"]) expect(jobKey(t, "Acme"), t).not.toBe(key);
  });

  it("reads the level wherever the title has it", () => {
    const key = jobKey("Senior Java Developer", "Acme");
    for (const t of ["Java Developer (Senior)", "Sr. Java Developer", "Starszy Java Developer"]) expect(jobKey(t, "Acme")).toBe(key);
  });
});

describe("parsing hints", () => {
  it("reads seniority and work mode", () => {
    expect(seniorityFrom("Starszy specjalista (senior)")).toBe("senior");
    expect(seniorityFrom("Specjalista (Mid / Regular)")).toBe("mid");
    expect(seniorityFrom("Tech Lead Java")).toBe("lead");
    expect(workModeFrom("Praca zdalna")).toBe("remote");
    expect(workModeFrom("Praca hybrydowa (3 dni)")).toBe("hybrid");
  });
});

describe("filterReason", () => {
  const base = { title: "Java Developer", company: "X", url: "u", source: "justjoin" as const };

  it("keeps matching offers and remote ones anywhere", () => {
    expect(filterReason({ ...base, location: "Kraków", workMode: "hybrid" }, profile)).toBeUndefined();
    expect(filterReason({ ...base, location: "Gdańsk", workMode: "remote" }, profile)).toBeUndefined();
  });

  it("knows English and regional names of cities", () => {
    const p: Profile = { ...DEFAULT_PROFILE, modeLocations: { hybrid: ["Warszawa", "Kraków", "Gdańsk"] } };
    for (const location of ["Warsaw", "Cracow, Poland", "Trójmiasto", "Gdansk"]) expect(filterReason({ ...base, location, workMode: "hybrid" }, p)).toBeUndefined();
    expect(filterReason({ ...base, location: "Poznań", workMode: "hybrid" }, p)).toMatch(/lokalizacja/);
    expect(filterReason({ ...base, location: "Warszawa", workMode: "hybrid" }, { ...p, modeLocations: { hybrid: ["Warsaw"] } })).toBeUndefined();
  });

  it("limits hybrid and office to their own cities, never remote", () => {
    const p: Profile = { ...DEFAULT_PROFILE, workModes: ["remote", "hybrid"], modeLocations: { hybrid: ["Wrocław"], office: [] } };
    expect(filterReason({ ...base, location: "Wrocław", workMode: "hybrid" }, p)).toBeUndefined();
    expect(filterReason({ ...base, location: "Warszawa", workMode: "hybrid" }, p)).toMatch(/lokalizacja Warszawa \(hybrid\)/);
    expect(filterReason({ ...base, location: "Warszawa", workMode: "remote" }, p)).toBeUndefined();
    // Unknown mode: only the enabled on-site modes count (office is off).
    expect(filterReason({ ...base, location: "Warszawa" }, p)).toMatch(/lokalizacja/);
    expect(filterReason({ ...base, location: "Wrocław, Fabryczna" }, p)).toBeUndefined();
  });

  it("checks a scan's offers against the phrases: title or skill tags, every word of a phrase", () => {
    const kw = ["engineering manager", "head of engineering", "r&d manager"];
    const leads: Profile = { ...profile, seniority: ["mid", "senior", "lead"] };
    expect(matchesKeywords({ title: "Engineering Manager II, Extract" }, kw)).toBe(true);
    expect(matchesKeywords({ title: "Head of Software Engineering" }, kw)).toBe(true);
    expect(matchesKeywords({ title: "R&D Manager" }, kw)).toBe(true);
    expect(matchesKeywords({ title: "Senior Data Engineer" }, kw)).toBe(false);
    expect(matchesKeywords({ title: "Product Manager" }, kw)).toBe(false);
    // The words must come in order and together, not scattered across the title.
    expect(matchesKeywords({ title: "Senior Project Manager (Custom Application Development, AI)" }, ["development manager"])).toBe(false);
    expect(matchesKeywords({ title: "Web Development Project Manager" }, ["development manager"])).toBe(false);
    expect(matchesKeywords({ title: "Sr.Director, Platform Engineering" }, ["director of engineering"])).toBe(true);
    expect(matchesKeywords({ title: "Backend Developer", skills: ["Java"] }, ["java"])).toBe(true);
    expect(filterReason({ ...base, title: "Senior Product Manager" }, leads, { keywords: kw })).toBe("tytuł nie pasuje do fraz");
    // Without the scan's phrases (offers added by hand or from alerts) the title is not checked.
    expect(filterReason({ ...base, title: "Senior Product Manager" }, leads)).toBeUndefined();
  });

  it("knows the other names of an engineering leadership role", () => {
    const kw = ["engineering manager", "head of engineering", "r&d manager"];
    const ok = ["Engineering Director", "VP of Engineering", "Manager, Software Engineering", "Engineering Team Leader - Platform", "Head of R&D", "Head of Software Development", "Senior Manager, Product & Engineering", "Kierownik zespołu programistów", "Development Team Manager", "Engineering Teams Manager (Payments)", "Developer Team Lead", "Engineering Menager", "Head of Cloud & Platform Engineering"];
    for (const title of ok) expect(matchesKeywords({ title }, kw), title).toBe(true);
    const no = ["Business Development Manager", "Head of Business Development", "Director, Product Development", "Delivery Manager", "Software Engineer", "DevOps Team Lead", "Lead Developer", "Senior Project Manager (Custom Application Development, AI)", "Head of Sales"];
    for (const title of no) expect(matchesKeywords({ title }, kw), title).toBe(false);
    // Only for those who look for such roles, and at the level they look for.
    expect(matchesKeywords({ title: "VP of Engineering" }, ["java"])).toBe(false);
    expect(matchesKeywords({ title: "VP of Engineering" }, ["engineering manager"])).toBe(false);
  });

  it("keeps an offer that names only the bottom of its range", () => {
    expect(filterReason({ ...base, salaries: [{ currency: "PLN", period: "month", monthlyPln: { min: 15000 } }] }, profile)).toBeUndefined();
  });

  it("respects the contract and skips offers abroad", () => {
    const uop: Profile = { ...profile, contracts: ["uop"] };
    const b2b = { currency: "PLN", period: "month" as const, contract: "b2b" as const, monthlyPln: { min: 25000, max: 30000 } };
    const perm = { ...b2b, contract: "uop" as const };
    expect(filterReason({ ...base, salaries: [b2b] }, uop)).toBe("umowa B2B");
    expect(filterReason({ ...base, salaries: [b2b, perm] }, uop)).toBeUndefined();
    expect(filterReason({ ...base }, uop)).toBeUndefined();
    expect(filterReason({ ...base, workMode: "remote", location: "Monachium", abroad: true }, profile)).toMatch(/poza Polską/);
    expect(filterReason({ ...base, source: "remotive", workMode: "remote", abroad: true }, profile)).toBeUndefined();
  });

  it("finds untouched new offers that the current filters would not let in", () => {
    const p: Profile = { ...profile, keywords: ["engineering manager"], contracts: ["uop"], seniority: ["mid", "senior", "lead"] };
    const jobs = [
      job({ id: "1", title: "Product Manager" }),
      job({ id: "2", title: "Engineering Manager" }),
      job({ id: "3", title: "Product Manager", starred: true }),
      job({ id: "4", title: "Product Manager", source: "linkedin" }),
      job({ id: "5", title: "Engineering Manager", salaries: [{ currency: "PLN", period: "month", contract: "b2b" }] }),
    ];
    expect(inboxMismatches(jobs, p).map((m) => [m.job.id, m.reason])).toEqual([
      ["1", "tytuł nie pasuje do fraz"],
      ["5", "umowa B2B"],
    ]);
  });

  it("skips excluded words, other cities, other levels, low pay", () => {
    expect(filterReason({ ...base, title: "PHP Developer" }, profile)).toMatch(/php/);
    expect(filterReason({ ...base, location: "Gdańsk", workMode: "hybrid" }, profile)).toMatch(/lokalizacja/);
    expect(filterReason({ ...base, title: "Junior Java Developer" }, profile)).toMatch(/junior/);
    expect(filterReason({ ...base, workMode: "office" }, profile)).toMatch(/office/);
    expect(
      filterReason({ ...base, salaries: [{ currency: "PLN", period: "month", monthlyPln: { min: 9000, max: 12000 } }] }, profile),
    ).toMatch(/widełki/);
  });
});

describe("stackMatch", () => {
  it("counts skills found in the CV and profile", () => {
    const p = { skills: ["Kafka"], cv: { text: "5 lat Java, Spring Boot i PostgreSQL", fileName: "", uploadedAt: "", hash: "" } };
    expect(stackMatch(["Java", "Spring Boot", "Kafka", "AWS"], p)).toBe(75);
    expect(stackMatch([], p)).toBeUndefined();
    expect(stackMatch(["Java"], { skills: [] })).toBeUndefined();
  });
});

describe("todos", () => {
  const now = Date.parse("2026-11-10T12:00:00Z");

  const researched = (at: string) => ({
    x: { name: "X", summary: "", ratings: [], pros: [], cons: [], flags: [], sources: [], researchedAt: at },
  });

  it("lists follow-ups, due steps and expiring offers", () => {
    const list = todos(
      [
        job({ id: "1", status: "applied", statusChangedAt: "2026-11-01T00:00:00Z" }),
        job({ id: "2", status: "interview", nextStep: { text: "Rozmowa", date: "2026-11-10" } }),
        job({ id: "3", status: "interesting", expiresAt: "2026-11-12T00:00:00Z" }),
        job({ id: "4", status: "applied", statusChangedAt: "2026-11-08T00:00:00Z" }),
      ],
      undefined,
      now,
      researched("2026-11-05T00:00:00Z"),
    );
    expect(list.map((t) => [t.jobId, t.kind])).toEqual([
      ["2", "next_step"],
      ["2", "interview_prep"],
      ["3", "expiring"],
      ["1", "follow_up"],
    ]);
  });

  it("asks once per company for research of active offers, and again when it is old", () => {
    const jobs = [job({ id: "1", status: "interesting" }), job({ id: "2", status: "applied", statusChangedAt: "2026-11-09T00:00:00Z" }), job({ id: "3" })];
    expect(todos(jobs, undefined, now).filter((t) => t.kind === "research").map((t) => t.jobId)).toEqual(["1"]);
    expect(todos(jobs, undefined, now, researched("2026-08-01T00:00:00Z")).some((t) => t.kind === "research")).toBe(true);
  });
});

describe("offers waiting for the user", () => {
  const now = Date.parse("2026-11-10T12:00:00Z");
  const fit = (score: number) => ({ score, verdict: "good" as const, summary: "", strengths: [], gaps: [], ratedAt: "" });

  it("asks about picked offers left alone, expired ones and finished interviews", () => {
    const list = todos(
      [
        job({ id: "1", status: "interesting", statusChangedAt: "2026-11-06T00:00:00Z" }),
        job({ id: "2", status: "applying", statusChangedAt: "2026-11-09T12:00:00Z" }),
        job({ id: "3", status: "interesting", statusChangedAt: "2026-11-01T00:00:00Z", expiresAt: "2026-11-08T00:00:00Z" }),
        job({ id: "4", status: "interview", statusChangedAt: "2026-11-01T00:00:00Z", nextStep: { text: "Rozmowa", date: "2026-11-09" } }),
      ],
      undefined,
      now,
    ).filter((t) => t.kind !== "research");
    expect(list.map((t) => [t.jobId, t.kind])).toEqual([["3", "expiring"], ["4", "debrief"], ["1", "stuck"]]);
  });

  it("queues the applications most worth sending", () => {
    const q = sendQueue(
      [
        job({ id: "best", status: "interesting", fit: fit(82) }),
        job({ id: "ready", status: "applying", fit: fit(70), documents: { cv: { markdown: "x", updatedAt: "" } } }),
        job({ id: "ending", status: "interesting", fit: fit(60), expiresAt: "2026-11-12T00:00:00Z" }),
        job({ id: "weak", status: "interesting", fit: fit(30) }),
        job({ id: "expired", status: "interesting", fit: fit(90), expiresAt: "2026-11-09T00:00:00Z" }),
        job({ id: "sent", status: "applied", fit: fit(95) }),
        job({ id: "new", fit: fit(95) }),
      ],
      now,
    );
    expect(q.map((x) => x.jobId)).toEqual(["ready", "ending", "best"]);
    expect(q[0]).toMatchObject({ ready: true });
    expect(q[1].why).toContain("wygasa za 2 dni");
  });

  it("puts a fresh offer before a better rated ghost, and names the company already applied to", () => {
    const q = sendQueue(
      [
        job({ id: "ghost", company: "G", status: "interesting", fit: fit(86), publishedAt: "2026-07-01T00:00:00Z" }),
        job({ id: "fresh", company: "F", status: "interesting", fit: fit(75), publishedAt: "2026-11-10T00:00:00Z" }),
        job({ id: "sent", company: "F sp. z o.o.", status: "applied" }),
      ],
      now,
    );
    expect(q.map((x) => x.jobId)).toEqual(["fresh", "ghost"]);
    expect(q[0].why).toContain("masz już aplikację w tej firmie");
    const refused = sendQueue([job({ id: "x", company: "R", status: "interesting" }), job({ id: "y", company: "R", status: "closed", closedReason: "rejected" })], now);
    expect(refused[0].why).toContain("ta firma niedawno odmówiła");
    expect(q[1].why.join()).toMatch(/wystawiana od \d+ dni/);
  });

  it("finds active applications and recent refusals of one company", () => {
    const own = job({ id: "own", company: "Acme" });
    const list = [
      own,
      job({ id: "no", company: "ACME S.A.", status: "closed", closedReason: "rejected" }),
      job({ id: "old", company: "Acme", status: "closed", closedReason: "rejected", statusChangedAt: "2025-11-01T00:00:00Z" }),
      job({ id: "in", company: "Acme", status: "interview" }),
      job({ id: "picked", company: "Acme", status: "interesting" }),
    ];
    expect(sameCompany(list, own, now).map((j) => j.id)).toEqual(["in", "no"]);
  });

  it("calls an offer hot only when it is new, just published and good", () => {
    const at = "2026-11-10T00:00:00Z";
    const list = [
      job({ id: "yes", fit: fit(80), publishedAt: at }),
      job({ id: "stack", stackMatch: 90, publishedAt: at }),
      job({ id: "again", fit: fit(90), publishedAt: at, firstPublishedAt: "2026-08-01T00:00:00Z" }),
      job({ id: "weak", fit: fit(60), publishedAt: at }),
      job({ id: "undated", fit: fit(90) }),
    ];
    expect(hotOffers(list, now).map((j) => j.id)).toEqual(["yes", "stack"]);
  });

  it("reminds weekly of career pages the scan cannot read", () => {
    expect(careersApi("https://jobs.lever.co/acme/123")).toEqual({ system: "lever", board: "acme" });
    expect(careersApi("https://boards.greenhouse.io/embed/job_board?for=acme")).toEqual({ system: "greenhouse", board: "acme" });
    expect(careersApi("https://acme.pl/kariera")).toBeUndefined();
    const t = (name: string, over = {}) => ({ name, careersUrl: "https://x.pl", ...over });
    expect(targetsToCheck([t("a"), t("b", { checkedAt: "2026-11-08T00:00:00Z" }), t("c", { checkedAt: "2026-11-01T00:00:00Z" }), t("d", { careersUrl: "https://jobs.ashbyhq.com/d" })], now).map((x) => x.name)).toEqual(["a", "c"]);
  });
});

it("groups the reasons by kind", () => {
  expect(["poza Polską (London)", "lokalizacja Kraków (hybrid)", "umowa B2B"].map(reasonGroup)).toEqual(["poza Polską", "lokalizacja", "umowa B2B"]);
});

describe("offers not rated yet", () => {
  const f = (score: number) => ({ score, verdict: "good" as const, summary: "", strengths: [], gaps: [], ratedAt: "" });

  it("ignores the team's technologies for a manager and never puts a guess above a good rating", () => {
    const em = (id: string, stackMatch: number, publishedAt: string) => job({ id, title: "Engineering Manager", stackMatch, publishedAt });
    const list = [em("em67", 67, "2026-11-01"), em("em0", 0, "2026-11-05"), job({ id: "rated60", fit: f(60) }), job({ id: "rated15", fit: f(15) }), job({ id: "dev90", title: "Java Developer", stackMatch: 90 })];
    expect(list.sort(compareJobs).map((j) => j.id)).toEqual(["rated60", "dev90", "em0", "em67", "rated15"]);
  });
});

it("points out offers in the user's city turned away only by the work mode", () => {
  const p = { ...profile, seniority: [], workModes: ["remote", "hybrid"] as Profile["workModes"], modeLocations: { hybrid: ["Wrocław"], office: [] }, contracts: ["uop"] as Profile["contracts"] };
  const at = (location: string, over = {}) => filterReason({ title: "Engineering Manager", company: "X", url: "u", source: "justjoin", workMode: "office", location, ...over }, p);
  expect(at("Wrocław, Gdańsk")).toBe("Twoje miasto, inny tryb pracy (office)");
  expect(reasonGroup(at("Wrocław")!)).toBe("Twoje miasto, inny tryb pracy");
  expect(at("Gdańsk")).toBe("tryb office");
  expect(at("Wrocław", { salaries: [{ currency: "PLN", period: "month", contract: "b2b", min: 1 }] })).toBe("umowa B2B");
});

describe("staleness", () => {
  const now = Date.parse("2026-11-10T12:00:00Z");
  const at = { foundAt: "2026-11-09T00:00:00Z" };
  it("flags long-listed and repeatedly re-published offers", () => {
    expect(staleness({ ...at, firstPublishedAt: "2026-11-01T00:00:00Z" }, now)).toBeUndefined();
    expect(staleness({ ...at, firstPublishedAt: "2026-09-20T00:00:00Z" }, now)).toMatchObject({ level: "old", days: 51 });
    expect(staleness({ ...at, firstPublishedAt: "2026-09-20T00:00:00Z", refreshCount: 2 }, now)?.text).toBe("Możliwa oferta-widmo: wystawiana od 51 dni, odświeżana 2×");
    expect(staleness({ ...at, firstPublishedAt: "2026-07-01T00:00:00Z" }, now)?.level).toBe("ghost");
  });
});
