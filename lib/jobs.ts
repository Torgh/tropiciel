import { followUpState, MAX_FOLLOW_UPS } from "./followup";
import { localDay } from "./format";
import { bestMonthly } from "./salary";
import { allSteps, isTask } from "./steps";
import { ABROAD, type CompanyInfo, type TargetCompany, type Job, type JobInput, type Profile, type Seniority, type Status, type WorkMode } from "./types";

/** Lowercase, no Polish diacritics, no punctuation. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ł/g, "l")
    .replace(/[^a-z0-9+#]+/g, " ")
    .trim();
}

const COMPANY_NOISE = /\b(sp z o o|sp zoo|spolka z ograniczona odpowiedzialnoscia|s a|sa|sp k|sp j|ltd|gmbh|inc|llc|poland|polska|group|sp)\b/g;
const TITLE_NOISE = /\b(m f d|f m x|m f x|k m|m k|f m|m f|remote|zdalnie|hybrid|hybrydowo|b2b|uop|100)\b/g;

export function companyKey(company: string): string {
  return fold(company).replace(COMPANY_NOISE, " ").replace(/\s+/g, " ").trim();
}

/** The same role at the same company is one card, whichever portal it came from. */
export function jobKey(title: string, company: string): string {
  const words = fold(withoutPlace(title)).replace(TITLE_NOISE, " ").split(" ").filter(Boolean).map((w) => LEVEL_WORD[w] ?? w);
  // "Java Developer (Senior)" and "Sr. Java Developer" are one title: the level goes first.
  const level = [...new Set(words.filter((w) => LEVELS.has(w)))].sort();
  return `${companyKey(company)}|${[...level, ...words.filter((w) => !LEVELS.has(w))].join(" ")}`;
}

/** Cities portals put at the end of a title, folded. */
const TITLE_PLACES = new Set(
  "warszawa warsaw krakow cracow wroclaw poznan gdansk gdynia sopot trojmiasto katowice gliwice lodz lublin szczecin bydgoszcz torun rzeszow bialystok kielce olsztyn opole bielsko biala czestochowa radom zielona gora polska poland remote zdalnie zdalna hybrid hybrydowo hybrydowa".split(" "),
);

/** "Java Developer - Wrocław" and "Java Developer (Kraków, hybrydowo)" without the place. */
function withoutPlace(title: string): string {
  const m = title.match(/^(.*\S)\s*(?:\s[-–—|]\s|[,(/])\s*([^-–—|(]+?)\)?\s*$/);
  if (!m) return title;
  const place = fold(m[2]).split(" ").filter(Boolean);
  return place.length && place.every((w) => TITLE_PLACES.has(w)) ? withoutPlace(m[1]) : title;
}

const LEVEL_WORD: Record<string, string> = { sr: "senior", starszy: "senior", jr: "junior", mlodszy: "junior", regular: "mid" };
const LEVELS = new Set(["senior", "junior", "mid"]);

/** Names the same city goes by in offers, folded. */
const CITY_NAMES: Record<string, string[]> = {
  warszawa: ["warsaw"],
  krakow: ["cracow"],
  wroclaw: ["breslau"],
  poznan: ["posen"],
  gdansk: ["danzig", "trojmiasto", "tricity", "tri city"],
  gdynia: ["trojmiasto", "tricity", "tri city"],
  sopot: ["trojmiasto", "tricity", "tri city"],
  trojmiasto: ["gdansk", "gdynia", "sopot", "tricity", "tri city"],
};

/** Whether an offer's location names the user's city, in Polish or English. */
export function inCity(location: string, city: string): boolean {
  const loc = ` ${fold(location)} `;
  const own = fold(city);
  if (!own) return false;
  const base = CITY_NAMES[own] ? own : (Object.keys(CITY_NAMES).find((k) => k !== "trojmiasto" && CITY_NAMES[k][0] === own) ?? own);
  return [own, base, ...(CITY_NAMES[base] ?? [])].some((n) => loc.includes(n));
}

const bigWords = (s: string) => new Set(fold(s).split(" ").filter((w) => w.length >= 4));

/**
 * Whether two offers with the same title and company are different jobs after all (an agency hiring for two clients):
 * clearly different descriptions, or pay for the same contract that does not overlap. Unsure means the same job.
 */
export function differentOffer(a: Pick<Job, "description" | "salaries">, b: Pick<Job, "description" | "salaries">): boolean {
  if (a.description && b.description) {
    const [x, y] = [bigWords(a.description), bigWords(b.description)];
    const smaller = Math.min(x.size, y.size);
    if (smaller >= 15) return [...x].filter((w) => y.has(w)).length / smaller < 0.7;
  }
  return a.salaries.some((s) =>
    b.salaries.some((t) => {
      const [m, n] = [s.monthlyPln, t.monthlyPln];
      return s.contract === t.contract && !!m?.min && !!m.max && !!n?.min && !!n.max && (m.max < n.min || n.max < m.min);
    }),
  );
}

export function seniorityFrom(text: string | undefined): Seniority | undefined {
  if (!text) return undefined;
  const t = fold(text);
  if (/\b(intern|stazysta|staz|praktykant|trainee)\b/.test(t)) return "intern";
  if (/\b(lead|principal|staff|architect|head|expert|ekspert|kierownik|manager|menedzer|director|dyrektor|vp|vice president|c level)\b/.test(t)) return "lead";
  if (/\b(senior|starszy|sr)\b/.test(t)) return "senior";
  if (/\b(junior|mlodszy|jr|entry)\b/.test(t)) return "junior";
  if (/\b(mid|regular|specjalista)\b/.test(t)) return "mid";
  return undefined;
}

export function workModeFrom(text: string | undefined): WorkMode | undefined {
  if (!text) return undefined;
  const t = fold(text);
  if (/zdaln|remote|home office/.test(t)) return "remote";
  if (/hybry|hybrid/.test(t)) return "hybrid";
  if (/stacjonar|office|on site|onsite|full office/.test(t)) return "office";
  return undefined;
}

/** Where the user's skills come from: the CV text and the profile's skill list. */
export type SkillSource = { skills: string[]; cv?: { text: string; hash?: string } };

/** Share of the offer's listed skills that the user has (CV text + profile skills). */
export function stackMatch(skills: string[], profile: SkillSource): number | undefined {
  if (!skills.length) return undefined;
  const hay = ` ${fold(`${profile.cv?.text ?? ""} ${profile.skills.join(" ")}`)} `;
  if (hay.trim().length === 0) return undefined;
  const hit = skills.filter((s) => {
    const f = fold(s);
    return f.length > 0 && hay.includes(` ${f} `);
  }).length;
  return Math.round((hit / skills.length) * 100);
}

export function matchedSkills(skills: string[], profile: SkillSource): Set<string> {
  const hay = ` ${fold(`${profile.cv?.text ?? ""} ${profile.skills.join(" ")}`)} `;
  return new Set(skills.filter((s) => fold(s) && hay.includes(` ${fold(s)} `)));
}

/** The cities the user accepts for an on-site mode; empty = whole Poland. */
export function citiesFor(profile: Pick<Profile, "locations" | "modeLocations">, mode: "hybrid" | "office"): string[] {
  return profile.modeLocations?.[mode] ?? profile.locations;
}

const KEYWORD_FILLER = new Set(["of", "and", "the", "for", "in", "i", "w", "z", "dla"]);

/**
 * Whether the offer is about one of the search phrases: every word of some phrase is in the title or the skill
 * tags. Portal search is full-text and loose ("engineering manager" also returns "Senior Data Engineer").
 */
export function matchesKeywords(input: Pick<JobInput, "title" | "skills" | "niceSkills">, keywords: string[]): boolean {
  const words = (s: string) => fold(s).split(" ").filter((w) => w && !KEYWORD_FILLER.has(w));
  const phrases = keywords.map(words).filter((p) => p.length);
  if (!phrases.length) return true;
  const title = words(input.title);
  const tags = [...(input.skills ?? []), ...(input.niceSkills ?? [])].map((t) => words(t).join(" "));
  if (phrases.some((p) => inOrder(title, p) || tags.includes(p.join(" ")))) return true;
  // The same engineering-leadership role under another name: "VP of Engineering", "Kierownik zespołu programistów".
  const levels = new Set(keywords.map(leadershipLevel).filter(Boolean));
  const level = levels.size ? leadershipLevel(input.title) : undefined;
  return !!level && levels.has(level);
}

const ENG = "(?:engineering|development|r d|research and development)";
const ENG_MOD = "(?:(?:software|platform|cloud|technology|tech|it) )*";
const TEAM_MANAGER = new RegExp(
  [
    `\\b${ENG} (?:teams? )?manager\\b`,
    `\\b${ENG} teams? (?:leader|lead)\\b`,
    "\\b(?:software |web |mobile )?developers? teams? (?:leader|lead|manager)\\b",
    `\\bmanager (?:of )?${ENG_MOD}${ENG}\\b`,
    "\\bmanager (?:of )?product engineering\\b",
    "\\b(?:kierownik|menedzer) (?:zespolu |dzialu )?(?:programistow|rozwoju oprogramowania|inzynierii|r d)\\b",
  ].join("|"),
);
const HEAD_OF = new RegExp(
  [
    `\\b(?:head|vp|vice president|director|dyrektor) (?:of )?${ENG_MOD}${ENG}\\b`,
    `\\b${ENG} director\\b`,
    "\\bdyrektor (?:dzialu |ds )?(?:rozwoju oprogramowania|inzynierii|r d)\\b",
  ].join("|"),
);

/** Whether a phrase or a title names a manager of engineers, or the head of engineering. */
function leadershipLevel(text: string): "manager" | "head" | undefined {
  // "Menager" is a common misspelling in Polish titles.
  const t = fold(text).replace(/\bmenager\b/g, "manager");
  // "Business Development" and "Product Development" are other trades.
  if (/\b(business|product|corporate|sales|talent) development\b/.test(t)) return undefined;
  if (HEAD_OF.test(t)) return "head";
  return TEAM_MANAGER.test(t) ? "manager" : undefined;
}

/** Words that may sit inside a phrase in a title: "Head of Software Engineering" is a "head of engineering". */
const PHRASE_MODIFIERS = new Set(["software", "platform", "technology", "tech", "product", "it", "senior", "sr"]);

/** The phrase's words appear in the title in order, next to each other or split only by PHRASE_MODIFIERS. */
function inOrder(title: string[], phrase: string[]): boolean {
  for (let start = 0; start < title.length; start++) {
    if (title[start] !== phrase[0]) continue;
    let i = start + 1;
    let k = 1;
    while (k < phrase.length && i < title.length) {
      if (title[i] === phrase[k]) k++;
      else if (!PHRASE_MODIFIERS.has(title[i])) break;
      i++;
    }
    if (k === phrase.length) return true;
  }
  return false;
}

export const TITLE_MISMATCH = "tytuł nie pasuje do fraz";
/** Turned away only by the work mode, though it is in the user's city. */
export const NEARBY = "Twoje miasto, inny tryb pracy";

/** "lokalizacja Kraków (hybrid)" and "lokalizacja Warszawa (hybrid)" are one kind of reason. */
export const reasonGroup = (reason: string) => reason.replace(/^(lokalizacja|poza Polską|Twoje miasto, inny tryb pracy) .*$/, "$1");

/**
 * Why an offer should not even reach the board, or undefined to keep it. `keywords` (the scan's phrases) also
 * checks that the offer is really about them; offers added by hand or from e-mail alerts skip that check.
 */
export function filterReason(input: JobInput, profile: Profile, opts: { keywords?: string[] } = {}): string | undefined {
  const title = fold(input.title);
  if (opts.keywords && !matchesKeywords(input, opts.keywords)) return TITLE_MISMATCH;
  if (input.abroad && !ABROAD.includes(input.source)) return `poza Polską (${input.location ?? "?"})`;
  for (const word of profile.excludeKeywords) {
    const w = fold(word);
    if (w && ` ${title} `.includes(` ${w} `)) return `wykluczone słowo „${word}”`;
  }
  const ck = companyKey(input.company);
  if (profile.excludeCompanies.some((c) => companyKey(c) === ck && ck)) return "wykluczona firma";
  const seniority = input.seniority ?? seniorityFrom(input.title);
  if (seniority && profile.seniority.length && !profile.seniority.includes(seniority)) return `poziom ${seniority}`;
  if (input.workMode && profile.workModes.length && !profile.workModes.includes(input.workMode)) {
    // In the user's own city the mode is worth a second look, unless something else is wrong with the offer too.
    const own = [...profile.locations, ...Object.values(profile.modeLocations ?? {}).flat()].find((c) => inCity(input.location ?? "", c));
    if (own) return filterReason({ ...input, workMode: "remote" }, { ...profile, workModes: [] }, opts) ?? `${NEARBY} (${input.workMode})`;
    return `tryb ${input.workMode}`;
  }
  if (input.workMode !== "remote" && input.location) {
    // A known mode is checked against its own cities; an unknown one against any on-site mode the user wants.
    const modes = input.workMode ? [input.workMode] : (["hybrid", "office"] as const).filter((m) => !profile.workModes.length || profile.workModes.includes(m));
    const lists = modes.map((m) => citiesFor(profile, m));
    const loc = fold(input.location);
    const anywhere = /cala polska|whole poland|poland$|polska$/.test(loc);
    if (lists.length && !lists.some((l) => !l.length) && !anywhere && !lists.flat().some((c) => inCity(input.location!, c))) {
      return `lokalizacja ${input.location}${input.workMode ? ` (${input.workMode})` : ""}`;
    }
  }
  // Contract: skipped only when the offer names its contracts and none is one the user accepts.
  const named = (input.salaries ?? []).map((s) => s.contract).filter((c): c is "b2b" | "uop" | "uz" => c === "b2b" || c === "uop" || c === "uz");
  if (profile.contracts.length && named.length && !named.some((c) => profile.contracts.includes(c))) {
    return `umowa ${[...new Set(named)].map((c) => c.toUpperCase()).join("/")}`;
  }
  if (profile.minMonthlyPln && input.salaries?.length) {
    const best = bestMonthly(input.salaries);
    // "od 15 000" says nothing about the top of the range: such an offer stays.
    const top = best?.max;
    if (top && top < profile.minMonthlyPln * 0.9) return "widełki poniżej oczekiwań";
  }
  return undefined;
}

export function isStale(job: Job, days: number, now = Date.now()): boolean {
  return now - Date.parse(job.statusChangedAt) > days * 86_400_000;
}

/** An offer waiting for the user's answer is on the list this many days ahead. */
const DECIDE_SOON_DAYS = 4;

export interface Todo {
  jobId: string;
  kind: "follow_up" | "next_step" | "expiring" | "stuck" | "debrief" | "outdated_fit" | "outdated_cv" | "research" | "interview_prep" | "decide";
  text: string;
  /** The same without the offer's name, for lists that show the offer beside it. */
  short: string;
  date?: string;
  /** Reminded often enough: closing the offer is the likely next step. */
  giveUp?: boolean;
}

export const ACTIVE: Status[] = ["interesting", "applying", "applied", "interview", "offer"];

/** Days a picked offer may wait before the board asks about it. */
const STUCK_DAYS: Partial<Record<Status, number>> = { interesting: 3, applying: 2 };

/** Research older than this is offered again. */
const RESEARCH_DAYS = 60;

export function companyResearch(companies: Record<string, CompanyInfo> | undefined, company: string): CompanyInfo | undefined {
  return companies?.[companyKey(company)];
}

/**
 * The "Do ogarnięcia" list: follow-ups, due next steps, expiring offers the user cares about, and
 * employers of active offers that Claude has not researched yet.
 */
export function todos(jobs: Job[], cvHash: string | undefined, now = Date.now(), companies?: Record<string, CompanyInfo>): Todo[] {
  const out: Todo[] = [];
  const researchAsked = new Set<string>();
  const today = localDay(new Date(now));
  for (const j of jobs) {
    const who = `${j.title} @ ${j.company}`;
    // The day after an interview its card asks how it went, instead of repeating the old date.
    const steps = allSteps(j);
    const talk = j.status === "interview" ? steps.find((s) => s.date && s.date < today && !isTask(s)) : undefined;
    const nextTalk = steps.find((s) => !isTask(s) && s !== talk);
    if (talk) {
      const short = "Po rozmowie: zapisz, jak poszło, podziękuj i ustal następny krok";
      out.push({ jobId: j.id, kind: "debrief", text: `${short} (${who})`, short, date: talk.date });
    }
    if (j.status === "offer" && j.decideBy && Date.parse(j.decideBy) - now < DECIDE_SOON_DAYS * 86_400_000) {
      const short = j.decideBy < today ? "Minął termin odpowiedzi na ofertę: odezwij się do firmy" : "Odpowiedz na ofertę";
      out.push({ jobId: j.id, kind: "decide", text: `${short} (${who}, do ${j.decideBy})`, short, date: j.decideBy });
    }
    for (const s of steps) {
      if (s === talk || !s.date || s.date > today || !ACTIVE.includes(j.status)) continue;
      const short = isTask(s) && s.date < today ? `Minął termin: ${s.text}. Oddaj albo poproś o przedłużenie` : s.text;
      out.push({ jobId: j.id, kind: "next_step", text: `${short} – ${who}`, short, date: s.date });
    }
    const fu = followUpState(j, now);
    if (fu?.due) {
      const again = fu.count ? ` (${fu.count + 1}. raz)` : "";
      const short = `Brak odpowiedzi od ${fu.quietDays} dni – przypomnij się${again}`;
      out.push({ jobId: j.id, kind: "follow_up", text: `${short}: ${who}`, short });
    } else if (fu?.giveUp) {
      const short = `Cisza mimo ${MAX_FOLLOW_UPS} przypomnień – rozważ zamknięcie`;
      out.push({ jobId: j.id, kind: "follow_up", text: `${short}: ${who}`, short, giveUp: true });
    }
    // Only a task planned (homework): there is no talk to prepare for yet.
    if (j.status === "interview" && (steps.length ? !!nextTalk : true) && !j.documents?.prep) {
      out.push({ jobId: j.id, kind: "interview_prep", text: `Przygotuj się do rozmowy: ${who}`, short: "Przygotuj się do rozmowy", date: nextTalk?.date });
    }
    if (j.status === "interesting" || j.status === "applying") {
      const expires = j.expiresAt?.slice(0, 10);
      const left = j.expiresAt ? (Date.parse(j.expiresAt) - now) / 86_400_000 : Infinity;
      const waits = Math.floor((now - Date.parse(j.statusChangedAt)) / 86_400_000);
      if (left < 0) {
        const short = "Oferta wygasła: sprawdź, czy jest aktualna, albo ją zamknij";
        out.push({ jobId: j.id, kind: "expiring", text: `${short} (${who})`, short, date: expires });
      } else if (left > 3 && waits >= STUCK_DAYS[j.status]!) {
        const short = j.status === "applying" ? `Aplikacja zaczęta ${waits} dni temu: dokończ ją i wyślij` : `Czeka od ${waits} dni: aplikuj albo odrzuć`;
        out.push({ jobId: j.id, kind: "stuck", text: `${short} (${who})`, short });
      } else if (left <= 3) {
        const short = `Oferta wygasa za ${Math.ceil(left)} dni`;
        out.push({ jobId: j.id, kind: "expiring", text: `${short}: ${who}`, short, date: expires });
      }
    }
    const ck = companyKey(j.company);
    if (ACTIVE.includes(j.status) && !j.demo && !researchAsked.has(ck)) {
      const info = companies?.[ck];
      if (!info || now - Date.parse(info.researchedAt) > RESEARCH_DAYS * 86_400_000) {
        researchAsked.add(ck);
        out.push({ jobId: j.id, kind: "research", text: `Sprawdź firmę ${j.company} (opinie, czym się zajmuje)`, short: `Sprawdź firmę ${j.company}` });
      }
    }
    const madeFrom = j.documents?.cv?.cvHash;
    if ((j.status === "interesting" || j.status === "applying") && cvHash && madeFrom && madeFrom !== cvHash) {
      const short = "Dopasowane CV powstało z Twojej starej wersji: odśwież je przed wysłaniem";
      out.push({ jobId: j.id, kind: "outdated_cv", text: `${short} (${who})`, short });
    }
    if (j.fit && cvHash && j.fit.cvHash && j.fit.cvHash !== cvHash && ACTIVE.includes(j.status)) {
      out.push({ jobId: j.id, kind: "outdated_fit", text: `Ocena sprzed zmiany CV: ${who}`, short: "Ocena sprzed zmiany CV" });
    }
  }
  return out.sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
}

export interface QueueItem {
  jobId: string;
  /** Tailored CV saved. */
  ready: boolean;
  /** Why it is worth sending today, most pressing first. */
  why: string[];
}

const REJECTED_DAYS = 180;

/** Other applications to the same company: in progress first, then rejections of the last half a year. */
export function sameCompany(jobs: Job[], job: Pick<Job, "id" | "company" | "demo">, now = Date.now()): Job[] {
  const key = companyKey(job.company);
  if (!key) return [];
  const active = (j: Job) => j.status === "applied" || j.status === "interview" || j.status === "offer";
  const rejected = (j: Job) => j.status === "closed" && j.closedReason === "rejected" && now - Date.parse(j.statusChangedAt) < REJECTED_DAYS * 86_400_000;
  return jobs
    .filter((j) => j.id !== job.id && !!j.demo === !!job.demo && (active(j) || rejected(j)) && companyKey(j.company) === key)
    .sort((a, b) => Number(active(b)) - Number(active(a)) || b.statusChangedAt.localeCompare(a.statusChangedAt));
}

const HOT_DAYS = 2;
const HOT_SCORE = 75;
const HOT_STACK = 80;

/** New, just published and a good match: worth an application the same day. The best first. */
export function hotOffers(jobs: Job[], now = Date.now()): Job[] {
  const since = now - HOT_DAYS * 86_400_000;
  return jobs
    .filter((j) => !j.demo && j.status === "new" && Date.parse(j.firstPublishedAt ?? j.publishedAt ?? "") >= since)
    .filter((j) => (j.fit ? j.fit.score >= HOT_SCORE : (techMatch(j) ?? 0) >= HOT_STACK))
    .sort(compareJobs);
}

/** How many applications the board proposes for one day. */
export const QUEUE_SIZE = 5;

/** "Wyślij dziś": the picked offers most worth an application now – expiring, started, prepared, best rated. */
export function sendQueue(jobs: Job[], now = Date.now(), limit = QUEUE_SIZE): QueueItem[] {
  return jobs
    .filter((j) => j.status === "interesting" || j.status === "applying")
    .map((job) => {
      const left = job.expiresAt ? (Date.parse(job.expiresAt) - now) / 86_400_000 : undefined;
      const age = (now - Date.parse(job.firstPublishedAt ?? job.publishedAt ?? job.foundAt)) / 86_400_000;
      const ready = !!job.documents?.cv;
      const why: string[] = [];
      let points = expectedScore(job);
      if (left != null && left <= 3) {
        points += 40;
        why.push(left < 1 ? "wygasa dziś" : `wygasa za ${Math.ceil(left)} dni`);
      }
      if (ready) {
        points += 25;
        why.push("CV gotowe");
      }
      if (job.status === "applying") points += 15;
      if (job.starred) points += 10;
      const stale = staleness(job, now);
      if (age <= 3) {
        points += 10;
        why.push("świeża oferta");
      } else if (stale) {
        // Listed for months: probably nobody is hiring, so a fresh offer goes first.
        points -= stale.level === "ghost" ? 40 : 15;
        why.push(`wystawiana od ${stale.days} dni`);
      }
      const there = sameCompany(jobs, job, now)[0];
      if (there) {
        points -= 10;
        why.push(there.status === "closed" ? "ta firma niedawno odmówiła" : "masz już aplikację w tej firmie");
      }
      if (job.fit) why.push(`ocena ${job.fit.score}`);
      return { job, points, ready, why, left };
    })
    // A weak match is not worth a day's slot unless the user started it, and an expired offer cannot be answered.
    .filter((x) => (x.left == null || x.left >= 0) && (x.job.status === "applying" || x.job.starred || !x.job.fit || x.job.fit.score >= 45))
    .sort((a, b) => b.points - a.points || a.job.id.localeCompare(b.job.id))
    .slice(0, limit)
    .map(({ job, ready, why }) => ({ jobId: job.id, ready, why }));
}

/** Career pages the scan reads itself (public job-board APIs meant for it). */
export function careersApi(url: string | undefined): { system: "greenhouse" | "lever" | "ashby"; board: string } | undefined {
  const m = (re: RegExp) => url?.match(re)?.[1];
  const gh = m(/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/(?:embed\/job_board\?for=)?([\w-]+)/i);
  if (gh) return { system: "greenhouse", board: gh };
  const lever = m(/jobs\.lever\.co\/([\w.-]+)/i);
  if (lever) return { system: "lever", board: lever };
  const ashby = m(/jobs\.ashbyhq\.com\/([\w.%-]+)/i);
  return ashby ? { system: "ashby", board: decodeURIComponent(ashby) } : undefined;
}

const TARGET_CHECK_DAYS = 7;

/** Target companies whose career page the scan cannot read and nobody looked at for a week. */
export function targetsToCheck(targets: TargetCompany[] | undefined, now = Date.now()): TargetCompany[] {
  return (targets ?? []).filter((t) => !careersApi(t.careersUrl) && (!t.checkedAt || now - Date.parse(t.checkedAt) >= TARGET_CHECK_DAYS * 86_400_000));
}

/**
 * The stack match as a sign of fit. For a manager of engineers it says little (offers list the team's tools, not the
 * job), so there it is not shown or counted.
 */
export const techMatch = (job: Pick<Job, "title" | "stackMatch">): number | undefined => (leadershipLevel(job.title) ? undefined : job.stackMatch);

/** Claude's score, or a cautious guess for an offer not rated yet: never above a good rating, never below a weak one. */
export function expectedScore(job: Pick<Job, "title" | "stackMatch" | "fit">): number {
  if (job.fit) return job.fit.score;
  if (leadershipLevel(job.title)) return 50;
  return job.stackMatch == null ? 40 : 30 + job.stackMatch * 0.3;
}

/** Board order inside a column: Claude's score (a guess for the unrated), then the newest. */
export function compareJobs(a: Job, b: Job): number {
  if (!!a.starred !== !!b.starred) return a.starred ? -1 : 1;
  const diff = expectedScore(b) - expectedScore(a);
  if (diff) return diff;
  return (b.publishedAt ?? b.foundAt).localeCompare(a.publishedAt ?? a.foundAt);
}

export interface Staleness {
  /** Days since the earliest known publication. */
  days: number;
  level: "old" | "ghost";
  text: string;
}

/**
 * Offers listed for months, or re-published again and again, are often not really being filled
 * ("ghost jobs") – worth a question before investing in an application.
 */
export function staleness(job: Pick<Job, "firstPublishedAt" | "publishedAt" | "foundAt" | "refreshCount">, now = Date.now()): Staleness | undefined {
  const first = [job.firstPublishedAt, job.publishedAt, job.foundAt].filter((d): d is string => !!d && !Number.isNaN(Date.parse(d))).sort()[0];
  if (!first) return undefined;
  const days = Math.floor((now - Date.parse(first)) / 86_400_000);
  const refreshes = job.refreshCount ?? 0;
  const again = refreshes ? `, odświeżana ${refreshes}×` : "";
  if (days >= 90 || (days >= 45 && refreshes >= 2)) {
    return { days, level: "ghost", text: `Możliwa oferta-widmo: wystawiana od ${days} dni${again}` };
  }
  if (days >= 45) return { days, level: "old", text: `Wystawiana od ${days} dni${again}` };
  return undefined;
}

/** Portals Tropiciel searches itself by phrase: only their offers are checked against the phrases again. */
const PHRASE_SEARCHED = new Set(["justjoin", "nofluff", "bulldogjob", "remotive", "himalayas", "careers"]);

/**
 * New offers the current filters would not let in (e.g. after the filters got stricter): untouched scan results
 * only – no star, notes, history or documents, not test data.
 */
export function inboxMismatches(jobs: Job[], profile: Profile): { job: Job; reason: string }[] {
  const out: { job: Job; reason: string }[] = [];
  for (const j of jobs) {
    if (j.status !== "new" || j.demo || j.starred || j.notes || j.events?.length || j.documents) continue;
    const input: JobInput = { ...j, salaries: j.salaries };
    const reason = filterReason(input, profile, { keywords: PHRASE_SEARCHED.has(j.source) ? profile.keywords : undefined });
    if (reason) out.push({ job: j, reason });
  }
  return out;
}
