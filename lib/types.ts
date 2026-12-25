/** Shared data model of Tropiciel: used by the board, the API routes, the scanner and the MCP server. */

export const SOURCES = ["linkedin", "justjoin", "nofluff", "bulldogjob", "pracuj", "protocol", "olx", "remotive", "himalayas", "careers", "other"] as const;
export type SourceId = (typeof SOURCES)[number];

export const SOURCE_LABEL: Record<SourceId, string> = {
  linkedin: "LinkedIn",
  justjoin: "Just Join IT",
  nofluff: "No Fluff Jobs",
  bulldogjob: "Bulldogjob",
  pracuj: "Pracuj.pl",
  protocol: "theprotocol.it",
  olx: "OLX",
  remotive: "Remotive",
  himalayas: "Himalayas",
  careers: "Strona firmy",
  other: "Inne",
};

/**
 * Sources the scanner searches by itself. LinkedIn's public search is opt-in (it throttles quickly);
 * LinkedIn, Pracuj.pl and OLX offers arrive from the user: screenshots, links, saved e-mail alerts (.eml).
 */
export const SCANNABLE: SourceId[] = ["justjoin", "nofluff", "bulldogjob", "linkedin", "remotive", "himalayas", "careers"];

/** Remote job boards from abroad: a different market (often USD/EUR), so off unless the user wants them. */
export const ABROAD: SourceId[] = ["remotive", "himalayas"];

export const STATUSES = ["new", "interesting", "applying", "applied", "interview", "offer", "closed"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  new: "Nowe",
  interesting: "Ciekawe",
  applying: "Aplikuję",
  applied: "Wysłane",
  interview: "Rozmowy",
  offer: "Oferta",
  closed: "Zamknięte",
};

export const CLOSED_REASONS = ["not_for_me", "rejected", "expired", "withdrew", "accepted"] as const;
export type ClosedReason = (typeof CLOSED_REASONS)[number];
export const CLOSED_LABEL: Record<ClosedReason, string> = {
  not_for_me: "Nie dla mnie",
  rejected: "Odrzucili",
  expired: "Wygasła",
  withdrew: "Wycofałem się",
  accepted: "Przyjęta 🎉",
};

/** Why a company turned the user down. "silent": it gave no reason. */
export const REJECT_REASONS = ["experience", "skills", "pay", "other_candidate", "cancelled", "language", "silent"] as const;
export type RejectReason = (typeof REJECT_REASONS)[number];
export const REJECT_LABEL: Record<RejectReason, string> = {
  experience: "Za mało doświadczenia",
  skills: "Brak technologii",
  pay: "Oczekiwania finansowe",
  other_candidate: "Wybrali kogoś innego",
  cancelled: "Rekrutacja wstrzymana",
  language: "Język",
  silent: "Nie podali powodu",
};

/** Why the user turned an offer down: one click after rejecting it, used to tighten filters and ratings. */
export const DISMISS_REASONS = ["pay", "stack", "level", "location", "company", "contract"] as const;
export type DismissReason = (typeof DISMISS_REASONS)[number];
export const DISMISS_LABEL: Record<DismissReason, string> = {
  pay: "Pieniądze",
  stack: "Technologie",
  level: "Poziom / rola",
  location: "Miejsce / tryb",
  company: "Firma",
  contract: "Umowa",
};

/** How the application went out: shows which way gets answers. */
export const CHANNELS = ["portal", "company_site", "referral", "recruiter", "other"] as const;
export type Channel = (typeof CHANNELS)[number];
export const CHANNEL_LABEL: Record<Channel, string> = {
  portal: "Portal z ofertami",
  company_site: "Strona firmy",
  referral: "Polecenie",
  recruiter: "Rekruter",
  other: "Inaczej",
};

/** The person to write to about an application. */
export interface Contact {
  name?: string;
  role?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
}

/** An employer the user wants to work for: its career page is watched. */
export interface TargetCompany {
  name: string;
  careersUrl?: string;
  note?: string;
  /** When the user (or Claude) last looked at a page the scan cannot read. */
  checkedAt?: string;
}

export type WorkMode = "remote" | "hybrid" | "office";
export const WORK_MODE_LABEL: Record<WorkMode, string> = { remote: "Zdalnie", hybrid: "Hybrydowo", office: "Stacjonarnie" };

export type Seniority = "intern" | "junior" | "mid" | "senior" | "lead";
export const SENIORITIES: Seniority[] = ["intern", "junior", "mid", "senior", "lead"];
export const SENIORITY_LABEL: Record<Seniority, string> = {
  intern: "Staż",
  junior: "Junior",
  mid: "Mid",
  senior: "Senior",
  lead: "Lead / Expert",
};

export type Contract = "b2b" | "uop" | "uz" | "other";
export const CONTRACT_LABEL: Record<Contract, string> = { b2b: "B2B", uop: "UoP", uz: "UZ", other: "inna" };

export type Period = "hour" | "day" | "month" | "year";

export interface Salary {
  min?: number;
  max?: number;
  currency: string;
  period: Period;
  contract?: Contract;
  /** true = brutto, false = netto (B2B is netto + VAT). */
  gross?: boolean;
  /** min/max per month in PLN, filled in on import (hourly × 168, NBP rates). */
  monthlyPln?: { min?: number; max?: number };
}

export type Verdict = "strong" | "good" | "partial" | "weak";
export const VERDICT_LABEL: Record<Verdict, string> = {
  strong: "Świetne dopasowanie",
  good: "Dobre dopasowanie",
  partial: "Częściowe",
  weak: "Słabe",
};

/** Claude's assessment of how well the user's CV fits the offer. */
export interface Fit {
  score: number;
  verdict: Verdict;
  summary: string;
  strengths: string[];
  gaps: string[];
  ratedAt: string;
  /** Hash of the CV the rating was made against: a new CV marks old ratings as outdated. */
  cvHash?: string;
}

/** Something that happened with an application: a status change, an e-mail from the company, a note. */
export const EVENT_KINDS = ["status", "sent", "follow_up", "reply", "interview_invite", "task", "rejection", "offer", "note"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];
export const EVENT_LABEL: Record<EventKind, string> = {
  status: "Zmiana etapu",
  sent: "Wysłano aplikację",
  follow_up: "Przypomnienie (follow-up)",
  reply: "Odpowiedź",
  interview_invite: "Zaproszenie na rozmowę",
  task: "Zadanie rekrutacyjne",
  rejection: "Odmowa",
  offer: "Oferta",
  note: "Notatka",
};
export const EVENT_ICON: Record<EventKind, string> = {
  status: "→",
  sent: "📤",
  follow_up: "🔔",
  reply: "✉️",
  interview_invite: "📅",
  task: "🧩",
  rejection: "✗",
  offer: "🎉",
  note: "📝",
};

export interface JobEvent {
  at: string;
  kind: EventKind;
  text: string;
  /** Who recorded it: the board, or Claude (from Gmail). */
  by?: "app" | "claude";
  /** The interview or deadline it names: the same message sent twice is recorded once. */
  date?: string;
  time?: string;
  /** For e-mails: sender and subject, so the user can find the message. */
  from?: string;
  subject?: string;
}

/** A document Claude tailored for this offer, as Markdown. */
export interface AppDoc {
  markdown: string;
  updatedAt: string;
  language?: "pl" | "en";
  /** What this CV puts first ("nacisk na ludzi"): the market page compares the answers per version. */
  variant?: string;
  /** The user's CV this one was made from (hash of its text), to notice when that has changed. */
  cvHash?: string;
}

export const DOC_KINDS = ["cv", "letter", "answers", "message", "prep"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const DOC_LABEL: Record<DocKind, string> = { cv: "CV", letter: "List motywacyjny", answers: "Odpowiedzi do formularza", message: "Wiadomość do rekrutera", prep: "Przygotowanie do rozmowy" };

export interface JobLink {
  source: SourceId;
  url: string;
}

export interface NextStep {
  text: string;
  /** YYYY-MM-DD */
  date?: string;
  /** HH:MM, local time. */
  time?: string;
  /** Set for steps from the company's messages: a missed task is not an interview to report on. */
  kind?: "interview" | "task";
}

export interface Job {
  id: string;
  /** Normalised company + title, used to merge the same offer found on several portals. */
  key: string;
  title: string;
  company: string;
  url: string;
  source: SourceId;
  /** Every portal the offer was found on (the first one is `source`). */
  links: JobLink[];
  /** Portal's own id, used to fetch the full description. */
  externalId?: string;
  /** Company logo URL from the portal. */
  logo?: string;
  location?: string;
  workMode?: WorkMode;
  seniority?: Seniority;
  salaries: Salary[];
  skills: string[];
  niceSkills?: string[];
  /** Short teaser from the listing. */
  summary?: string;
  /** Full description, fetched when the offer is opened or rated. */
  description?: string;
  descriptionFetchedAt?: string;
  publishedAt?: string;
  /** The earliest publication date any portal reported (re-published offers keep their first date here). */
  firstPublishedAt?: string;
  /** How many times the offer was re-published / bumped since Tropiciel first saw it. */
  refreshCount?: number;
  expiresAt?: string;
  foundAt: string;
  updatedAt: string;
  status: Status;
  statusChangedAt: string;
  closedReason?: ClosedReason;
  dismissReason?: DismissReason;
  fit?: Fit;
  /** Share (0–100) of the offer's listed skills that appear in the CV / profile skills: a quick pre-filter. */
  stackMatch?: number;
  starred?: boolean;
  notes?: string;
  appliedAt?: string;
  /** Next thing to do (follow-up, interview) and its date. */
  nextStep?: NextStep;
  /** Later steps planned beside it (lib/steps.ts). */
  moreSteps?: NextStep[];
  /** Who to write to. */
  contact?: Contact;
  /** How the application was sent. */
  channel?: Channel;
  /** The application's history, oldest first. */
  events?: JobEvent[];
  /** CV, cover letter and interview preparation tailored for this offer. */
  documents?: Partial<Record<DocKind, AppDoc>>;
  /** The tailored CV before the last "Popraw CV", to compare with or bring back. */
  previousCv?: AppDoc;
  /** What the offer asks for, in its own words, picked by Claude: the CV check looks for them in the tailored CV. */
  keywords?: string[];
  /** The documents as they were when the application went out: later edits do not change them. */
  sent?: { at: string; documents: Partial<Record<DocKind, AppDoc>> };
  /** When the portal was last asked whether the offer is still up (it was, unless expiresAt has passed). */
  aliveAt?: string;
  /** An earlier application to the same role (closed long ago, published again). */
  previousId?: string;
  /** What the company actually proposed (monthly PLN: B2B net, UoP gross), for the negotiation panel. */
  offered?: { monthly: number; contract: "b2b" | "uop" };
  /** The day by which the user has to answer the company's offer (YYYY-MM-DD). */
  decideBy?: string;
  /** Why the company said no, when it told. */
  rejectReason?: RejectReason;
  /** Test data (lib/demo.ts): removed together on request, never mixed with real offers. */
  demo?: boolean;
  /** Every location is outside Poland (kept only from the remote boards abroad). */
  abroad?: boolean;
}

export interface CvInfo {
  fileName: string;
  uploadedAt: string;
  hash: string;
  text: string;
}

/** Facts application forms ask for again and again, in the user's words. Claude never guesses them. */
export const FORM_ANSWERS = ["salary", "notice", "permit", "tools", "motivation", "other"] as const;
export type FormAnswer = (typeof FORM_ANSWERS)[number];
export const FORM_ANSWER_LABEL: Record<FormAnswer, string> = {
  salary: "Oczekiwania finansowe",
  notice: "Okres wypowiedzenia i możliwy start",
  permit: "Prawo do pracy",
  tools: "Narzędzia AI, których używasz",
  motivation: "Dlaczego zmieniasz pracę",
  other: "Inne stałe odpowiedzi",
};

export interface Profile {
  /** Search phrases sent to the portals ("java", "kotlin backend"). */
  keywords: string[];
  /** Cities; remote offers are always kept. Empty = whole Poland. Fallback for modes without their own list. */
  locations: string[];
  /** Cities per on-site mode (e.g. hybrid only in Wrocław); empty list = whole Poland. Remote is never limited. */
  modeLocations?: Partial<Record<"hybrid" | "office", string[]>>;
  workModes: WorkMode[];
  seniority: Seniority[];
  contracts: Contract[];
  /** Expected minimum per month in PLN (B2B netto or UoP brutto). Offers clearly below are skipped. */
  minMonthlyPln?: number;
  /** Words in a title that make an offer irrelevant ("php", "sap"). */
  excludeKeywords: string[];
  excludeCompanies: string[];
  /** Portals the scanner searches (only SCANNABLE ones matter; linkedin = the opt-in public search). */
  sources: Record<SourceId, boolean>;
  /** Skills the user has (extracted from the CV by Claude, editable). */
  skills: string[];
  /** Free text: what the user is looking for, deal-breakers, the domain they want. */
  about?: string;
  cv?: CvInfo;
  /** Employers whose career pages are watched. */
  targetCompanies?: TargetCompany[];
  /** Ready answers for application forms. */
  formAnswers?: Partial<Record<FormAnswer, string>>;
  /** Applications to send per week. */
  weeklyGoal?: number;
  /** What the scheduled morning run does after the scan: Claude rates the new offers and prepares packages. */
  morning?: { claude?: boolean; packages?: number };
  /** How the user would settle a B2B contract, for the "na rękę" estimates (lib/pay.ts). */
  pay?: {
    form?: "ryczalt" | "liniowy" | "skala";
    ryczaltRate?: number;
    zus?: "full" | "preferential" | "start";
    sickness?: boolean;
    costsMonthly?: number;
    unpaidDays?: number;
    /** UoP: higher employee costs for commuting from another town. */
    commuting?: boolean;
  };
  /** Getting-started steps the user ticks off themselves (the rest are detected). */
  onboarding?: { alerts?: boolean; gmail?: boolean; hidden?: boolean };
  updatedAt?: string;
}

export interface ScanSourceResult {
  source: SourceId;
  found: number;
  added: number;
  error?: string;
}

/** An offer the scan found but the profile's filters turned away: kept so the user can check the filters. */
export interface SkippedOffer {
  key: string;
  reason: string;
  /** When the scan last saw it. */
  at: string;
  offer: JobInput;
}

export interface ScanRecord {
  at: string;
  since: string;
  results: ScanSourceResult[];
  added: number;
  /** Offers in the user's own city turned away only by the work mode. */
  nearby?: number;
}

/** How the last scheduled morning run went. */
export interface MorningRecord {
  at: string;
  /** Problems the user should know about: a failed scan, a failed Claude run. */
  errors: string[];
}

/** A rating of the employer on a review site (GoWork.pl, Glassdoor, Indeed…). */
export interface CompanyRating {
  site: string;
  score: number;
  /** Top of the scale, e.g. 5. */
  outOf: number;
  reviews?: number;
  url?: string;
}

/** What Claude found out about an employer: shown with every offer from that company. */
export interface CompanyInfo {
  name: string;
  summary: string;
  industry?: string;
  size?: string;
  website?: string;
  /** "produkt", "software house", "body leasing / outsourcing", "agencja rekrutacyjna"… */
  kind?: string;
  ratings: CompanyRating[];
  pros: string[];
  cons: string[];
  /** Things to check or ask about in the interview (layoffs, frequent re-posting, unclear client). */
  flags: string[];
  sources: { title: string; url: string }[];
  researchedAt: string;
  /** Part of the test data. */
  demo?: boolean;
}

/** One skill to learn, chosen by Claude from the gaps that recur in the ratings. */
export interface LearningItem {
  skill: string;
  /** Why it is worth it: how many (good) offers ask for it. */
  why: string;
  /** A small project that shows the skill in the CV / on GitHub. */
  project: string;
  resources: { title: string; url: string }[];
  /** "weekend", "2–3 tygodnie"… */
  effort?: string;
  done?: boolean;
}

export interface LearningPlan {
  items: LearningItem[];
  createdAt: string;
  /** What it was based on, e.g. "38 ocenionych ofert z 90 dni". */
  basedOn?: string;
  /** Part of the test data. */
  demo?: boolean;
}

export interface Db {
  version: number;
  jobs: Record<string, Job>;
  scans: ScanRecord[];
  /** Until when each portal was searched for each phrase ("justjoin|engineering manager" → ISO time). */
  scanCursors?: Record<string, string>;
  morning?: MorningRecord;
  /** By companyKey(). */
  companies?: Record<string, CompanyInfo>;
  /** Until when Claude has gone through the mailbox for replies from employers. */
  mailCheckedAt?: string;
  learningPlan?: LearningPlan;
}

export const WEEKLY_GOAL = 5;

export const DEFAULT_PROFILE: Profile = {
  keywords: [],
  locations: [],
  workModes: ["remote", "hybrid"],
  seniority: ["mid", "senior"],
  contracts: ["b2b", "uop"],
  excludeKeywords: [],
  excludeCompanies: [],
  sources: { linkedin: false, justjoin: true, nofluff: true, bulldogjob: true, pracuj: true, protocol: true, olx: true, remotive: false, himalayas: false, careers: true, other: true },
  skills: [],
};

/** What a source returns for one offer, before it becomes a Job. */
export interface JobInput {
  title: string;
  company: string;
  url: string;
  source: SourceId;
  externalId?: string;
  logo?: string;
  location?: string;
  workMode?: WorkMode;
  seniority?: Seniority;
  salaries?: Salary[];
  skills?: string[];
  niceSkills?: string[];
  summary?: string;
  description?: string;
  publishedAt?: string;
  firstPublishedAt?: string;
  expiresAt?: string;
  /** Every location of the offer is outside Poland (from the portal's coordinates). */
  abroad?: boolean;
}
