/**
 * Tropiciel MCP server: Claude Code / Claude Desktop scans the job portals, rates offers against the
 * user's CV and moves cards on the board, using the user's own subscription (no API key).
 * It reads and writes the same data folder as the web app (TROPICIEL_HOME), so the board updates live.
 *
 *   claude mcp add --scope user tropiciel -e TROPICIEL_HOME=<data dir> -- <path-to-bun> <repo>/mcp/server.ts
 */
import fs from "node:fs";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { followUpState } from "../lib/followup";
import { computeEffectiveness, computeFunnel, computeInsights, MIN_SAMPLE, negotiation, POSITION_LABEL } from "../lib/insights";
import { blanksIn, checkCv, cvProblems } from "../lib/cvCheck";
import { runProblems } from "../lib/digest";
import { careersApi, citiesFor, compareJobs, companyResearch, reasonGroup, sameCompany, seniorityFrom, sendQueue, staleness, targetsToCheck, techMatch, TITLE_MISMATCH, todos } from "../lib/jobs";
import { b2bEquivalent, b2bNet, formatOnHand, onHandRange, paySettings, TAX_FORM_LABEL, uopNet, ZUS_LABEL, type B2bSettings } from "../lib/pay";
import { formatSalary, parseSalaryText } from "../lib/salary";
import { saveCv } from "../lib/server/cv";
import { pause } from "../lib/server/http";
import { blockedLink, parseEmail } from "../lib/server/email";
import { checkOffers } from "../lib/server/alive";
import { addJobs, restoreSkipped, scan } from "../lib/server/ingest";
import { jobWithDescription, logEvents, patchJobs, rateJobs, refilterInbox, saveCompany, saveDocument, savePackage, saveLearningPlan } from "../lib/server/jobOps";
import { linkedInJobId, offerFromLink, searchLink } from "../lib/server/sources";
import { jobIn, readDb, readProfile, readSkipped, updateProfile } from "../lib/server/store";
import {
  CHANNEL_LABEL,
  CHANNELS,
  CLOSED_LABEL,
  CLOSED_REASONS,
  CONTRACT_LABEL,
  DISMISS_LABEL,
  DISMISS_REASONS,
  DOC_KINDS,
  DOC_LABEL,
  EVENT_LABEL,
  FORM_ANSWER_LABEL,
  FORM_ANSWERS,
  SENIORITIES,
  SENIORITY_LABEL,
  SOURCE_LABEL,
  SOURCES,
  STATUS_LABEL,
  STATUSES,
  VERDICT_LABEL,
  WEEKLY_GOAL,
  WORK_MODE_LABEL,
  type Channel,
  type CompanyInfo,
  type Contact,
  type DismissReason,
  REJECT_LABEL,
  REJECT_REASONS,
  type RejectReason,
  type FormAnswer,
  type Job,
  type LearningPlan,
  type Profile,
} from "../lib/types";

const INSTRUCTIONS = `Tropiciel is the user's job-search board (jobs in Poland – the portal scan covers IT, offers the user sends can be from any field). Offers are cards in columns:
new → interesting → applying → applied → interview → offer, plus closed (with a reason). The user watches the board live
(http://127.0.0.1:3100), so make changes with the tools instead of only describing them. Refer to offers by job_id.

Goal: a job as soon as possible, so steer the user towards few, well-matched applications sent early, not towards
collecting offers. get_overview lists "Wyślij dziś" (at most 5): offer to prepare their packages.

Routine ("co nowego?", run every second day or so):
1. get_overview – what is new, unrated, and what needs a follow-up.
2. scan_portals – Just Join IT, No Fluff Jobs and Bulldogjob (plus, if the user turned them on, LinkedIn's public search
   and the remote boards from abroad Remotive and Himalayas – only offers open to Poland / Europe), plus the career
   pages of the target companies kept in Greenhouse, Lever or Ashby. Each portal and phrase continues from its own last
   success. The result says why offers were filtered out: when one reason hides many roles that fit the CV, say so and
   suggest changing that filter (list_skipped shows them and can put single ones on the board).
3. LinkedIn & Pracuj.pl / theprotocol.it / OLX – those portals block automated searches; never try to get around that
   (no other user agent, no headless or remote-controlled browser clicking through their pages, also not in the user's
   logged-in browser: LinkedIn's terms forbid bots and it can restrict the account). Their offers come from the user
   (see "Offers from the user" below) or, only if Gmail tools are connected, from their e-mail alerts since the last
   scan (from:jobalerts-noreply@linkedin.com OR from:jobs-listings@linkedin.com, from:pracuj.pl, from:theprotocol.it,
   from:olx.pl): read each offer's title, company, location and link and add them with add_jobs.
   No Gmail tools? Do not suggest connecting the mailbox – the user may keep it away from the agent on purpose. Ask
   instead for screenshots, links or saved alert e-mails (.eml files) of new offers (LinkedIn alerts, Pracuj.pl, OLX).
4. Rate the new offers against the CV (below), then give the user a short ranked summary: the best ones first with
   one line each on why, and what you set aside. Move clear mismatches to closed (not_for_me) only if the user agrees,
   or when they asked you to triage.
5. Research the employers get_overview lists under "Sprawdź firmę" (offers the user marked as interesting or further).
6. Replies from employers (Gmail, or screenshots of them): see "Mail" below.
7. Target companies get_overview lists under "Strony kariery do sprawdzenia": open each page with your web tools, add
   matching offers with add_job_links, then save_target_companies checked. A page you could not read: say so, do not mark it.

Offers from the user (screenshots, links, pasted text) – no mailbox needed:
- Links (LinkedIn job links, Just Join IT, No Fluff Jobs, company career pages…): add_job_links reads each one itself
  (title, company, location, salary, description). It does not fetch Pracuj.pl / theprotocol.it / OLX: for those, and
  for links it could not read, ask the user for a screenshot of the offer.
- Saved e-mails (.eml – a job alert or a message from an employer; Gmail: ⋮ → "Pobierz wiadomość"): read_email with the
  file path gives the sender, date, text and links. Alerts: LinkedIn offers → add_job_links with the links it lists;
  other offers (Pracuj.pl, OLX, theprotocol.it…) → add_jobs from what the e-mail text says about each one, with its
  link (it is not fetched). A message from an employer → log_events as in "Mail" (without checked_until).
- Screenshots (an e-mail alert, a LinkedIn / Pracuj.pl / OLX result list, one offer's page): read every offer visible in
  the image – title, company, location, work mode, salary as written, skills, and the description if it is shown – and
  add them with add_jobs (source linkedin / pracuj / protocol / olx / other, by what the screenshot shows). Pass the url only when
  it is visible; without it the card links to a search for the offer. Only what the image shows: never guess a
  company, salary or link that is cut off or unreadable – say what you skipped. If the screenshot shows a LinkedIn
  job id or link, prefer add_job_links.
- A later screenshot or link of an offer already on the board (same title and company) completes that card: add it
  again with add_jobs / add_job_links – the real link replaces the search link and a missing description is filled in.
- Then rate the new offers as in step 4.

Mail – replies from employers (log_events), from Gmail tools or from e-mails the user sends (screenshots, read_email
of a saved .eml; then do not pass checked_until, the mailbox was not checked):
- get_overview lists the applications to watch and the date the mailbox was last checked. Search from that date
  (minus a day) for each company's name and domain, and for recruiting systems that send on their behalf
  (greenhouse, lever, workable, teamtailor, smartrecruiters, recruitee, personio, erecruiter, pracuj.pl "Twoja aplikacja",
  LinkedIn "Your application was sent / viewed"), in Polish and English.
- Classify each relevant message: sent (confirmation that the application arrived), reply (any other answer),
  interview_invite (with the date as date, and "Rozmowa …" as text), task (home assignment, deadline as date), offer (the day to answer by as date),
  rejection, offer. One event per message; text = one Polish sentence with the substance; from and subject so the
  user can find it; time (HH:MM) only when the message gives the hour. The sender of a personal message becomes the card's
  contact by itself. The board then moves the card (invite → Rozmowy, rejection → Zamknięte, offer → Oferta).
- Only messages clearly about one of the user's applications; when unsure which offer it is, ask. Never invent dates.
  A new interview date replaces the planned interview (it was moved); when one message names two rounds, add the second with update_job
  add_step. An old message found after a rejection only goes to the history.
- Always pass checked_until (now) when you went through the mailbox, even if nothing was found.
- Report the findings briefly; suggest replies (e.g. confirming an interview slot) but do not send e-mails yourself.

Application package ("przygotuj pakiet do oferty …", also for several offers at once): one save_application_package per offer
with the CV, the letter, the answers and the message, written by the rules below. answers = short, ready-to-paste replies to what forms
usually ask: why this company, why this role, the most relevant achievement, salary expectation, availability / notice period, work mode,
links. Personal facts come only from "Stałe odpowiedzi" in get_profile, translated to the offer's language but not changed in substance.
Never guess them (notice period, salary, right to work), nor give the profile's minimum as the expectation: what is not there is
"[do uzupełnienia]". List these to the user, with the requirements the CV does not show; when the user answers, save it for next time
(update_profile form_answers). message = a note to the recruiter or hiring manager to send along with the application: max 80 words (LinkedIn invitations
take about 300 characters, so the first two sentences must stand on their own), one concrete match with the role, one question, no
clichés. cv_variant = 2-4 Polish words for what this CV puts first ("nacisk na ludzi", "nacisk na technologię"); reuse the names already
used, get_market_insights compares the answers per version. keywords = 8-15 terms the offer asks for, in its own words and including those
the CV lacks (skills, methods, "OKR", "DORA metrics"), not whole sentences. The result lists what the CV check found: shorten, add the terms
the user's own CV supports, correct figures it does not have, and save once more. Real gaps stay gaps: never add a term to satisfy the check. A new offer the user has not picked yet stays in the inbox.
check_offers first when the offer may be gone. If the offer has no description, ask for it first. The user sends the application and marks it as sent.

Tailored CV and cover letter (save_document for one document), when the user applies or asks:
- From get_profile (CV text, about) and get_job (description, fit gaps, company research). Write in the offer's
  language (Polish offer → Polish, English → English).
- CV: the user's real experience only – never invent skills, employers, dates, numbers or certificates. Tailor by
  ordering and emphasis: a 2–3 line profile aimed at this role, the most relevant experience and achievements first,
  the offer's keywords where the CV truthfully supports them (ATS), less relevant parts shortened. Keep contact data
  from the CV. Markdown: "# Name", contact line, "## Section" headings, "- " bullets, **bold**. 1–2 pages.
- Cover letter: max ~250 words, concrete: why this company (use the research), 2–3 matching achievements, what the
  user wants to build there. No clichés, no repeating the CV. Same Markdown subset; greeting and sign-off with the name.
- If something important is missing in the CV for this offer, say so to the user instead of filling it in.
- The board shows the documents with PDF (print view) and DOCX downloads; the user may edit them there.

Interview preparation (save_document kind "prep"), when a card reaches interview (get_overview lists "Przygotuj się do
rozmowy") or the user asks:
- From get_job (description, requirements, fit gaps, company research, history – who invited and for what kind of
  interview) and get_profile (CV). Write in Polish unless the interview is in English (then English).
- Sections ("## …"): Rozmowa (type, date, who, if known from the history); Pytania techniczne – 8–12 likely questions from
  the offer's stack and level, each with a short hint of what a good answer covers; Twoje przykłady – 3–4 stories from
  the CV in STAR form (sytuacja, zadanie, działanie, rezultat) mapped to the offer's requirements, only real experience;
  Braki i jak o nich mówić – the fit gaps, honestly framed (what is adjacent, how fast the user learns it);
  Pytania do firmy – 5–7 questions, using the research flags (e.g. turnover, end client, re-posted offer);
  Wynagrodzenie – the figure from the negotiation section of get_job and how to phrase it; Na koniec – a short checklist.
- Never invent the user's experience or numbers. Update the doc (get_document first) after each round if the user
  tells you how it went.

Follow-ups: get_overview lists applications without an answer (7+ days of silence, at most 2 reminders; after that it
suggests closing). The board has a ready template; when the user asks you to write one, make it short (max 120 words),
in the offer's language, gender-neutral in Polish, with one concrete point of fit from the rating – not pushy. Do not
send it yourself. When you find in Gmail that the user sent a reminder, log it with log_events kind follow_up.

After an interview get_overview asks how it went: record it (log_events note), set the next step, suggest a short thank-you, and
after 5 quiet days a question about the decision.

Contact and channel (update_job): save the recruiter's name, e-mail, phone or LinkedIn profile when the user or the offer names them, and
how the application went out (portal, company_site, referral, recruiter). get_market_insights compares the channels; with
fewer than about 10 applications in a channel call the numbers anecdotal. Before applying, ask whether the user knows someone there.

Negotiation (interview / offer stage), when the user asks about money or gets an offer:
- get_job shows a "Negocjacje" section: the company's proposal (update_job offered, when the user or an e-mail names an
  amount), the published range, the market for the level from the collected offers and a suggested figure with reasons.
  Use compare_pay for "na rękę" and B2B / UoP equivalents.
- Give the user: the figure to name (and a walk-away minimum), 2–3 arguments from their CV and the market, phrasing in
  Polish for "jakie są Pana/Pani oczekiwania?" and for a counter-offer, and what else to negotiate (B2B: paid days off,
  notice period, equipment, rate review; UoP: bonus, 50% KUP for creative work, remote, training budget).
- Say that the market numbers cover only offers Tropiciel collected. Never invent other companies' offers.

Learning plan (save_learning_plan), when the user asks what to learn or the plan is missing / older than ~2 months:
- From get_market_insights: the recurring gaps and the most requested skills missing from the CV, weighted towards
  offers rated 65+ (the ones within reach). Pick 3–5; skip what the CV may just be missing (ask the user instead).
- For each: why (numbers: "w 9 z 31 ocenionych ofert, w tym 5 z oceną 65+"), one small project that would prove it in the
  CV / on GitHub and fits the user's stack (concrete: what to build, which part shows the skill), effort, and 1–3
  resources – official docs or well-known free courses; only links you have checked exist.

Company research (save_company_research), with your web search / fetch tools:
- What the company does, product company vs software house vs body leasing / outsourcing vs recruitment agency
  (then who the end client is, if the offer says), size and headcount in Poland, recent news (layoffs, funding,
  acquisitions, restructuring) from the last 12–18 months.
- Opinions: GoWork.pl (most Polish employee reviews), Glassdoor, Indeed, Reddit (r/Polska, r/cscareerquestionsEU),
  4programmers.net, Wykop. Ratings only as published on the site, with the number of reviews and the link;
  never estimate a rating. Summarise recurring themes into pros / cons (short Polish phrases), not single reviews.
- flags: what to check or ask in the interview (e.g. "częste zwolnienia w 2026", "oferta wystawiana od miesięcy",
  "klient końcowy nieznany"). sources: the pages you used. If you found little, say so in the summary.
- One research per company; it is shown on every offer from that company.

Rating fit (rate_jobs):
- Read the CV and preferences once with get_profile, then each offer's full description with get_job.
- Score 0–100 from the evidence in the CV, not from guesses:
  must-have skills covered (~40), seniority & years of experience vs the role (~20), domain / type of work (~15),
  the user's preferences: work mode, location, contract, salary vs expectation, deal-breakers from "about" (~25).
- summary: 1–2 sentences in Polish, concrete ("5 lat Javy i Springa pokrywa core; brak Kafki i AWS").
- strengths / gaps: short Polish phrases naming the actual skill or requirement. A gap is something the offer requires
  that the CV does not show; say "nie widać w CV" when it may just be missing from the CV.
- 80+ strong, 65–79 good, 45–64 partial, <45 weak. Do not inflate: a realistic score is more useful.
- An offer marked "⚠ … oferta-widmo" (listed for months or re-published again and again) may not really be filled:
  say so in the summary and suggest asking the recruiter whether the process is open before investing time.
- get_market_insights shows why the user turns offers down ("Powody odrzucenia"): weigh those things more strictly.
- If the CV is missing, ask the user to upload it (Ustawienia on the board, or import_cv with a file path).
- Many new offers (more than ~25)? Triage first: from list_jobs (title, company, skills, stack match, salary) give the
  obvious mismatches a quick rating without opening them (summary starts with "Wstępnie:"), then open and rate properly
  only the promising ones. Suggest tightening the profile (keywords, cities, exclusions) when the noise is high.

Applying: when the user picks an offer, move it to applying, help tailor the CV / cover letter from the CV text
and the description, then to applied once sent (it records the date). Use next_step for interviews and follow-ups
("Rozmowa techniczna", date). get_overview lists follow-ups (no answer after 7 days) – suggest a short follow-up message.

Market (get_market_insights): when the user asks what the market says, what to learn, what to ask for or which
portals are worth it – interpret the numbers: where their expectation sits against the medians for their level,
which missing skills recur in good offers (and how hard each would be to show), which sources lead to interviews.
It covers only the offers Tropiciel collected (their keywords and filters), not the whole market – say so.

Answer in the user's language (Polish). The board UI is in Polish.`;

const server = new McpServer({ name: "tropiciel", title: "Tropiciel", version: "0.6.0" }, { instructions: INSTRUCTIONS });

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean };

const text = (t: string): ToolResult => ({ content: [{ type: "text", text: t }] });

function tool<A>(fn: (args: A) => Promise<string> | string): (args: A) => Promise<ToolResult> {
  return async (args) => {
    try {
      return text(await fn(args));
    } catch (e) {
      return { content: [{ type: "text", text: `Błąd: ${(e as Error).message}` }], isError: true };
    }
  };
}

const days = (iso?: string) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : undefined);

function oneLine(j: Job): string {
  const parts = [
    `${j.demo ? "[TEST] " : ""}[${j.id}] ${j.title} @ ${j.company}`,
    [j.workMode && WORK_MODE_LABEL[j.workMode], j.location].filter(Boolean).join(", "),
    j.salaries[0] ? formatSalary(j.salaries[0]) : "bez widełek",
    j.fit ? `fit ${j.fit.score}` : techMatch(j) != null ? `stack ${techMatch(j)}%` : "",
    j.links.map((l) => SOURCE_LABEL[l.source]).join("/"),
    j.publishedAt ? `${days(j.publishedAt)} d temu` : "",
    staleness(j)?.level === "ghost" ? `⚠ ${staleness(j)!.text}` : "",
  ];
  return parts.filter(Boolean).join(" · ");
}

/** "Na rękę: ≈ 14,9–17,3k na rękę (B2B)" with the user's B2B settings, or "" when it cannot be estimated. */
function onHand(j: Job): string {
  const s = paySettings(readProfile().pay);
  const parts = j.salaries
    .map((sal) => {
      const r = onHandRange(sal, s);
      return r && `${formatOnHand(r)} (${sal.contract === "b2b" ? "B2B" : "UoP"})`;
    })
    .filter(Boolean);
  return parts.length ? `Na rękę (szacunek 2026, ustawienia użytkownika): ${parts.join(" | ")}` : "";
}

function payText(s: B2bSettings): string {
  return `${TAX_FORM_LABEL[s.form]}${s.form === "ryczalt" ? ` ${s.ryczaltRate}%` : ""}, ${ZUS_LABEL[s.zus]}${s.sickness ? " + chorobowe" : ""}, koszty ${s.costsMonthly} zł/mies., dni bez wynagrodzenia: ${s.unpaidDays}`;
}

/** What leads to interviews; shares only for groups large enough to mean something. */
function effectText(): string[] {
  const e = computeEffectiveness(Object.values(readDb().jobs));
  const rows = (name: string, list: typeof e.scores) =>
    list.length ? `${name} (wysłane / rozmowy): ${list.map((r) => `${r.label} ${r.applied} / ${r.interviews}${r.applied < MIN_SAMPLE ? " (za mało danych)" : ` = ${Math.round((r.interviews / r.applied) * 100)}%`}`).join(", ")}` : "";
  return [
    rows("Według oceny oferty", e.scores),
    rows("Według wieku oferty przy wysłaniu", e.ages),
    e.rejections.length ? `Odmowy: ${e.rejections.map((r) => `${r.label} ${r.count}`).join(", ")}${e.reasons.length ? `; powody: ${e.reasons.map((r) => `${REJECT_LABEL[r.reason]} ${r.count}`).join(", ")}` : ""}` : "",
  ];
}

function funnelText(): string {
  const f = computeFunnel(Object.values(readDb().jobs));
  const pc = (v?: number) => (v == null ? "–" : `${Math.round(v * 100)}%`);
  return [
    `\nLejek użytkownika: ${f.stages.map((s) => `${s.label} ${s.count}`).join(" → ")}`,
    `Rozmowy: ${pc(f.interviewRate)} · jakakolwiek odpowiedź: ${pc(f.responseRate)}${f.rejected ? ` (odmowy bez rozmowy: ${f.rejected})` : ""}${f.medianDaysToAnswer != null ? ` · mediana czasu do odpowiedzi ${f.medianDaysToAnswer} d` : ""} · bez odpowiedzi > 14 dni: ${f.noAnswer}`,
    `Wysłane tygodniowo (8 tyg.): ${f.weekly.map((w) => w.applied).join(", ")}`,
    f.channels.length ? `Kanały (wysłane / odpowiedzi / rozmowy): ${f.channels.map((c) => `${c.channel === "unknown" ? "nie podano" : CHANNEL_LABEL[c.channel]} ${c.applied} / ${c.answered} / ${c.interviews}`).join(", ")}` : "",
    ...effectText(),
    f.cvs.length > 1 ? `Wersje CV (wysłane / odpowiedzi / rozmowy): ${f.cvs.map((c) => `${c.variant} ${c.applied} / ${c.answered} / ${c.interviews}`).join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function learningText(plan?: LearningPlan): string {
  if (!plan?.items.length) return "\nPlan nauki: brak (save_learning_plan).";
  return [
    `\nPlan nauki (z ${plan.createdAt.slice(0, 10)}${plan.basedOn ? `, ${plan.basedOn}` : ""}):`,
    ...plan.items.map((i) => `- ${i.done ? "✓ " : ""}${i.skill}${i.effort ? ` (${i.effort})` : ""}: ${i.project}`),
  ].join("\n");
}

function companyText(c: CompanyInfo): string {
  return [
    `## Firma: ${c.name} (research ${c.researchedAt.slice(0, 10)})`,
    c.summary,
    [c.kind, c.industry, c.size, c.website].filter(Boolean).join(" · "),
    c.ratings.length
      ? `Oceny: ${c.ratings.map((r) => `${r.site} ${r.score}/${r.outOf}${r.reviews ? ` (${r.reviews} opinii)` : ""}`).join(", ")}`
      : "",
    c.pros.length ? `+ ${c.pros.join("; ")}` : "",
    c.cons.length ? `− ${c.cons.join("; ")}` : "",
    c.flags.length ? `⚑ ${c.flags.join("; ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const zl = (v: number) => `${Math.round(v).toLocaleString("pl-PL")} zł`;

/** Interview / offer stage: the figures for the salary talk. */
function negotiationText(j: Job): string {
  if (j.status !== "interview" && j.status !== "offer") return "";
  const profile = readProfile();
  const bands = computeInsights(Object.values(readDb().jobs), profile, { days: 180 }).salary;
  const rows = negotiation(j, bands, { minMonthly: profile.minMonthlyPln });
  if (!rows.length) return "\n## Negocjacje\nBrak widełek i za mało ofert z widełkami – zapytaj użytkownika o propozycję firmy (update_job offered) i użyj compare_pay.";
  return [
    "\n## Negocjacje (rynek z ofert Tropiciela, 180 dni)",
    ...rows.map((n) =>
      [
        `${n.contract === "b2b" ? "B2B netto" : "UoP brutto"}:`,
        n.offered != null ? `  propozycja firmy ${zl(n.offered)}` : "",
        n.range ? `  widełki ${n.range.min != null ? zl(n.range.min) : "?"}–${n.range.max != null ? zl(n.range.max) : "?"}` : "",
        n.band ? `  rynek (${n.band.seniority}): mediana ${zl(n.band.median)}, 25–75%: ${zl(n.band.p25)}–${zl(n.band.p75)}, n=${n.band.n}` : "",
        n.position ? `  pozycja: ${POSITION_LABEL[n.position]}` : "",
        `  sugerowana kwota: ${zl(n.ask)}`,
        ...n.reasons.map((r) => `  - ${r}`),
      ]
        .filter(Boolean)
        .join("\n"),
    ),
  ].join("\n");
}

/** What the check of the tailored CV found, for Claude to correct. */
function checkText(j: Job): string {
  const profile = readProfile();
  const c = checkCv(j, { cvText: profile.cv?.text, skills: profile.skills });
  if (!c) return "";
  const problems = cvProblems(c);
  return [
    `Kontrola CV: ${problems.length ? problems.map((p) => `\n- ${p}`).join("") : "bez uwag"}`,
    c.keywords.missing.length ? `Wymagane w ofercie, a nie widać ich w CV użytkownika (nie dopisuj): ${c.keywords.missing.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

function followUpText(j: Job): string {
  const f = followUpState(j);
  if (!f) return "";
  return `Follow-up${f.stage === "interview" ? " po rozmowie" : ""}: ${f.quietDays} d bez odpowiedzi, wysłano przypomnień: ${f.count}${f.due ? " – czas się przypomnieć" : f.giveUp ? " – rozważ zamknięcie" : ""}`;
}

/** Other applications to the same company, for an offer not sent yet. */
function sameCompanyText(j: Job): string {
  if (!["new", "interesting", "applying"].includes(j.status)) return "";
  const others = sameCompany(Object.values(readDb().jobs), j);
  return others.length ? `⚠ Inne aplikacje w tej firmie: ${others.map((o) => `${o.title} [${o.id}] ${o.status === "closed" ? "odmowa" : STATUS_LABEL[o.status]}`).join("; ")}. Powiedz o tym użytkownikowi.` : "";
}

/** Blanks that went out with an application: the user should know at once. */
function blanksText(jobs: Job[]): string {
  const left = jobs.filter((j) => j.status === "applied" && blanksIn(j));
  return left.length ? `\n⚠ W dokumentach zostały puste pola „[do uzupełnienia]”: ${left.map((j) => `${j.title} @ ${j.company} (${blanksIn(j)})`).join(", ")}. Zapytaj, czy wysłana wersja była uzupełniona.` : "";
}

function jobDetails(j: Job, company?: CompanyInfo): string {
  const lines = [
    `# ${j.title} @ ${j.company}`,
    `id: ${j.id} · status: ${STATUS_LABEL[j.status]}${j.closedReason ? ` (${CLOSED_LABEL[j.closedReason]}${j.dismissReason ? `: ${DISMISS_LABEL[j.dismissReason]}` : ""})` : ""}${j.starred ? " · ⭐" : ""}`,
    `Na tablicy: http://127.0.0.1:3100/?job=${j.id}`,
    `Link: ${j.url}${j.links.length > 1 ? ` (też: ${j.links.slice(1).map((l) => l.url).join(", ")})` : ""}`,
    `Miejsce: ${[j.workMode && WORK_MODE_LABEL[j.workMode], j.location].filter(Boolean).join(", ") || "?"}`,
    `Poziom: ${j.seniority ?? "?"}`,
    `Wynagrodzenie: ${j.salaries.length ? j.salaries.map(formatSalary).join(" | ") : "nie podano"}`,
    onHand(j),
    j.skills.length ? `Wymagane: ${j.skills.join(", ")}` : "",
    j.niceSkills?.length ? `Mile widziane: ${j.niceSkills.join(", ")}` : "",
    techMatch(j) != null ? `Zgodność stacku z CV (słowa kluczowe): ${techMatch(j)}%` : "",
    `Opublikowana: ${j.publishedAt?.slice(0, 10) ?? "?"}${j.firstPublishedAt && j.firstPublishedAt.slice(0, 10) !== j.publishedAt?.slice(0, 10) ? ` (pierwszy raz ${j.firstPublishedAt.slice(0, 10)})` : ""}${j.expiresAt ? ` · wygasa ${j.expiresAt.slice(0, 10)}` : ""}`,
    staleness(j) ? `⚠ ${staleness(j)!.text}` : "",
    j.fit
      ? `Ocena: ${j.fit.score}/100 – ${VERDICT_LABEL[j.fit.verdict]}. ${j.fit.summary}\n  + ${j.fit.strengths.join("; ")}\n  − ${j.fit.gaps.join("; ")}`
      : "Ocena: brak",
    j.notes ? `Notatki: ${j.notes}` : "",
    j.nextStep ? `Następny krok: ${j.nextStep.text}${j.nextStep.date ? ` (${j.nextStep.date}${j.nextStep.time ? ` ${j.nextStep.time}` : ""})` : ""}` : "",
    j.moreSteps?.length ? `Kolejne terminy: ${j.moreSteps.map((s) => `${s.text}${s.date ? ` (${s.date}${s.time ? ` ${s.time}` : ""})` : ""}`).join("; ")}` : "",
    j.contact ? `Kontakt: ${[j.contact.name, j.contact.role, j.contact.email, j.contact.phone, j.contact.linkedin].filter(Boolean).join(", ")}` : "",
    j.status === "offer" && j.decideBy ? `Odpowiedź na ofertę do: ${j.decideBy}` : "",
    j.rejectReason ? `Powód odmowy: ${REJECT_LABEL[j.rejectReason]}` : "",
    j.appliedAt ? `Wysłano: ${j.appliedAt}${j.channel ? ` (${CHANNEL_LABEL[j.channel]})` : ""}` : "",
    j.previousId ? `Wcześniejsza aplikacja na tę rolę: ${j.previousId}` : "",
    sameCompanyText(j),
    followUpText(j),
    j.events?.length ? `Historia:\n${j.events.map((e) => `  ${e.at.slice(0, 10)} ${EVENT_LABEL[e.kind]}: ${e.text}${e.subject ? ` [${e.subject}]` : ""}`).join("\n")}` : "",
    `Dokumenty: ${DOC_KINDS.filter((k) => j.documents?.[k]).map((k) => `${DOC_LABEL[k]} (${j.documents![k]!.updatedAt.slice(0, 10)})`).join(", ") || "brak"}`,
    j.sent ? `Wersja wysłana ${j.sent.at.slice(0, 10)}: ${Object.keys(j.sent.documents).join(", ")} (get_document sent: true)` : "",
    company ? `\n${companyText(company)}` : "Firma: brak researchu (save_company_research).",
    negotiationText(j),
    "",
    "## Opis",
    j.description ?? j.summary ?? "(brak)",
  ];
  return lines.filter((l) => l !== "").join("\n").replace("## Opis", "\n## Opis");
}

function profileText(p: Profile, includeCv: boolean): string {
  return [
    `Frazy wyszukiwania: ${p.keywords.join(", ") || "(brak – ustaw keywords)"}`,
    `Tryb i miasta: ${p.workModes.map((m) => (m === "remote" ? `${WORK_MODE_LABEL[m]} (cała Polska)` : `${WORK_MODE_LABEL[m]} (${citiesFor(p, m).join(", ") || "cała Polska"})`)).join(" · ") || "-"}`,
    `Poziom: ${p.seniority.join(", ")} · umowy: ${p.contracts.map((c) => CONTRACT_LABEL[c]).join(", ")}`,
    `Oczekiwania: ${p.minMonthlyPln ? `min ${p.minMonthlyPln} PLN/mies.` : "nie podano"}`,
    `Wykluczone słowa: ${p.excludeKeywords.join(", ") || "-"} · firmy: ${p.excludeCompanies.join(", ") || "-"}`,
    `Źródła: ${SOURCES.filter((s) => p.sources[s]).map((s) => SOURCE_LABEL[s]).join(", ")}`,
    `Firmy docelowe: ${(p.targetCompanies ?? []).map((t) => `${t.name}${t.careersUrl ? ` ${t.careersUrl}` : ""}${careersApi(t.careersUrl) ? " (skan)" : ""}`).join("; ") || "-"}`,
    `Umiejętności (profil): ${p.skills.join(", ") || "-"}`,
    `O mnie / czego szukam: ${p.about || "-"}`,
    `Stałe odpowiedzi do formularzy: ${FORM_ANSWERS.filter((k) => p.formAnswers?.[k]?.trim()).map((k) => `${FORM_ANSWER_LABEL[k]}: ${p.formAnswers![k]}`).join(" | ") || "brak"}`,
    `Rozliczenie B2B (do kwot „na rękę”): ${payText(paySettings(p.pay))}${p.pay?.commuting ? "; UoP: dojazd z innej miejscowości" : ""}`,
    p.cv
      ? `CV: ${p.cv.fileName} (wgrane ${p.cv.uploadedAt.slice(0, 10)}, ${p.cv.text.length} znaków)${includeCv ? `\n\n## Treść CV\n${p.cv.text}` : ""}`
      : "CV: BRAK – poproś użytkownika o wgranie CV w Ustawieniach albo przez import_cv.",
  ].join("\n");
}

server.registerTool(
  "get_overview",
  {
    title: "Overview",
    description: "Board summary: cards per column, unrated new offers, the last scan, profile gaps and what needs attention (follow-ups, next steps, expiring offers).",
    inputSchema: {},
  },
  tool(async () => {
    const db = readDb();
    const profile = readProfile();
    const jobs = Object.values(db.jobs);
    const per = STATUSES.map((s) => `${STATUS_LABEL[s]}: ${jobs.filter((j) => j.status === s).length}`).join(" · ");
    const unrated = jobs.filter((j) => j.status === "new" && !j.fit);
    const last = db.scans.at(-1);
    const todo = todos(jobs, profile.cv?.hash, Date.now(), db.companies);
    const watch = jobs.filter((j) => !j.demo && (["applied", "interview", "offer"].includes(j.status) || (j.status === "applying" && j.appliedAt)));
    const demo = jobs.filter((j) => j.demo).length;
    const queue = sendQueue(jobs.filter((j) => !j.demo));
    const targets = targetsToCheck(profile.targetCompanies);
    const problems = runProblems(last, db.morning, Date.now());
    const f = computeFunnel(jobs.filter((j) => !j.demo));
    const missing = [
      !profile.cv && "brak CV",
      !profile.keywords.length && "brak fraz wyszukiwania",
      !profile.minMonthlyPln && "brak minimalnej kwoty (zapytaj użytkownika; filtruje oferty i służy w negocjacjach)",
      !profile.formAnswers?.salary?.trim() && "brak stałej odpowiedzi o oczekiwania finansowe (zapytaj, update_profile form_answers)",
      !profile.formAnswers?.notice?.trim() && "brak okresu wypowiedzenia (zapytaj, update_profile form_answers)",
      !profile.skills.length && "brak listy umiejętności (wyciągnij z CV i zapisz update_profile skills)",
    ].filter(Boolean);
    return [
      per,
      `Nowe bez oceny: ${unrated.length}`,
      last
        ? `Ostatni skan: ${last.at.slice(0, 16).replace("T", " ")} (${days(last.at)} d temu), dodano ${last.added}. ${last.results
            .map((r) => `${SOURCE_LABEL[r.source]} ${r.added}/${r.found}${r.error ? " ⚠ " + r.error : ""}`)
            .join(", ")}`
        : "Jeszcze nie skanowano.",
      problems.length ? `Problemy: ${problems.join("; ")}` : "",
      `Cel tygodnia: ${f.weekly.at(-1)!.applied} z ${profile.weeklyGoal ?? WEEKLY_GOAL} aplikacji`,
      missing.length ? `Do uzupełnienia w profilu: ${missing.join(", ")}` : "",
      demo
        ? `Dane testowe na tablicy: ${demo} ofert [TEST] fikcyjnych firm – nie oceniaj ich, nie szukaj ich w Gmailu ani w sieci. Usunięcie: Ustawienia → Dane testowe albo bun run demo:clear.`
        : "",
      queue.length
        ? `\nWyślij dziś (najpierw te aplikacje):\n${queue
            .map((q) => `- [${q.jobId}] ${db.jobs[q.jobId].title} @ ${db.jobs[q.jobId].company}: ${[...q.why, q.ready ? "" : "brak pakietu (save_application_package)"].filter(Boolean).join(", ")}`)
            .join("\n")}`
        : "",
      targets.length ? `\nStrony kariery do sprawdzenia:\n${targets.map((t) => `- ${t.name}${t.careersUrl ? `: ${t.careersUrl}` : " (brak linku)"}${t.note ? ` (${t.note})` : ""}`).join("\n")}` : "",
      todo.length ? `\nDo ogarnięcia:\n${todo.map((t) => `- [${t.jobId}] ${t.text}`).join("\n")}` : "Do ogarnięcia: nic.",
      watch.length
        ? `\nMail – aplikacje do obserwowania (sprawdzono skrzynkę: ${db.mailCheckedAt ? db.mailCheckedAt.slice(0, 16).replace("T", " ") : "nigdy"}):\n${watch
            .map((j) => `- [${j.id}] ${j.company} – ${j.title} · ${STATUS_LABEL[j.status]}${j.appliedAt ? ` · wysłano ${j.appliedAt}` : ""}`)
            .join("\n")}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "get_profile",
  {
    title: "Get profile & CV",
    description: "The user's search preferences and the full text of their CV. Read it before rating offers.",
    inputSchema: { include_cv: z.boolean().optional().describe("Include the CV text (default true).") },
  },
  tool(async ({ include_cv }: { include_cv?: boolean }) => profileText(readProfile(), include_cv !== false)),
);

server.registerTool(
  "update_profile",
  {
    title: "Update profile",
    description:
      "Changes search preferences. Lists replace the old ones. skills = the user's skills as they appear in the CV (used for the quick stack match); about = what they look for and deal-breakers, in their words.",
    inputSchema: {
      keywords: z.array(z.string()).optional().describe('Search phrases sent to the portals, e.g. ["java", "kotlin"]. Short phrases work best.'),
      locations: z.array(z.string()).optional().describe("Cities for every on-site mode without its own list; empty = whole Poland. Remote offers are always kept."),
      mode_locations: z
        .object({ hybrid: z.array(z.string()).optional(), office: z.array(z.string()).optional() })
        .optional()
        .describe('Cities per mode, e.g. {"hybrid": ["Wrocław"]} = hybrid only in Wrocław; [] = whole Poland. Remote is never limited.'),
      work_modes: z.array(z.enum(["remote", "hybrid", "office"])).optional(),
      seniority: z.array(z.enum(SENIORITIES as [string, ...string[]])).optional(),
      contracts: z.array(z.enum(["b2b", "uop", "uz", "other"])).optional(),
      min_monthly_pln: z.number().nullable().optional().describe("Expected minimum per month in PLN; offers clearly below are skipped by the scan."),
      exclude_keywords: z.array(z.string()).optional(),
      exclude_companies: z.array(z.string()).optional(),
      sources: z.partialRecord(z.enum(SOURCES), z.boolean()).optional().describe("Turn portals on/off."),
      skills: z.array(z.string()).optional(),
      about: z.string().optional(),
      form_answers: z
        .partialRecord(z.enum(FORM_ANSWERS), z.string())
        .optional()
        .describe("Standing answers for application forms, in the user's words: salary expectation, notice period / start, right to work, AI tools they use, why they change jobs, other. Merged with the saved ones; an empty string clears one. Only what the user said."),
      weekly_goal: z.number().int().min(1).max(50).optional().describe("Applications to send per week."),
      morning_claude: z.boolean().optional().describe("Whether the scheduled morning run lets Claude rate new offers and prepare packages (uses the user's Claude limit): only when the user asks."),
      morning_packages: z.number().int().min(0).max(5).optional().describe("Packages prepared per morning, default 3."),
      pay: z
        .object({
          form: z.enum(["ryczalt", "liniowy", "skala"]).optional(),
          ryczalt_rate: z.number().optional().describe("12 for programming, 8.5 for some IT services."),
          zus: z.enum(["full", "preferential", "start"]).optional(),
          sickness: z.boolean().optional(),
          costs_monthly: z.number().optional(),
          unpaid_days: z.number().optional().describe("Days a year without pay on B2B (holidays, sick days)."),
          commuting: z.boolean().optional().describe("UoP: commuting from another town (higher employee costs)."),
        })
        .optional()
        .describe("How the user would settle B2B – used for the 'na rękę' estimates."),
    },
  },
  tool(async (a: {
    keywords?: string[];
    locations?: string[];
    mode_locations?: { hybrid?: string[]; office?: string[] };
    work_modes?: Profile["workModes"];
    seniority?: string[];
    contracts?: Profile["contracts"];
    min_monthly_pln?: number | null;
    exclude_keywords?: string[];
    exclude_companies?: string[];
    sources?: Partial<Profile["sources"]>;
    skills?: string[];
    about?: string;
    form_answers?: Partial<Record<FormAnswer, string>>;
    weekly_goal?: number;
    morning_claude?: boolean;
    morning_packages?: number;
    pay?: { form?: B2bSettings["form"]; ryczalt_rate?: number; zus?: B2bSettings["zus"]; sickness?: boolean; costs_monthly?: number; unpaid_days?: number; commuting?: boolean };
  }) => {
    const p = await updateProfile((p) => {
      if (a.keywords) p.keywords = a.keywords;
      if (a.locations) p.locations = a.locations;
      if (a.mode_locations) p.modeLocations = { ...p.modeLocations, ...a.mode_locations };
      if (a.work_modes) p.workModes = a.work_modes;
      if (a.seniority) p.seniority = a.seniority as Profile["seniority"];
      if (a.contracts) p.contracts = a.contracts;
      if (a.min_monthly_pln !== undefined) p.minMonthlyPln = a.min_monthly_pln ?? undefined;
      if (a.exclude_keywords) p.excludeKeywords = a.exclude_keywords;
      if (a.exclude_companies) p.excludeCompanies = a.exclude_companies;
      if (a.sources) p.sources = { ...p.sources, ...a.sources };
      if (a.skills) p.skills = a.skills;
      if (a.about !== undefined) p.about = a.about;
      if (a.form_answers) p.formAnswers = Object.fromEntries(Object.entries({ ...p.formAnswers, ...a.form_answers }).filter(([, v]) => v?.trim()));
      if (a.weekly_goal) p.weeklyGoal = a.weekly_goal;
      if (a.morning_claude !== undefined || a.morning_packages !== undefined)
        p.morning = { ...p.morning, ...(a.morning_claude !== undefined && { claude: a.morning_claude }), ...(a.morning_packages !== undefined && { packages: a.morning_packages }) };
      if (a.pay) {
        const q = a.pay;
        p.pay = {
          ...p.pay,
          ...(q.form && { form: q.form }),
          ...(q.ryczalt_rate != null && { ryczaltRate: q.ryczalt_rate }),
          ...(q.zus && { zus: q.zus }),
          ...(q.sickness != null && { sickness: q.sickness }),
          ...(q.costs_monthly != null && { costsMonthly: q.costs_monthly }),
          ...(q.unpaid_days != null && { unpaidDays: q.unpaid_days }),
          ...(q.commuting != null && { commuting: q.commuting }),
        };
      }
    });
    return `Zapisano.\n${profileText(p, false)}`;
  }),
);

server.registerTool(
  "import_cv",
  {
    title: "Import CV from a file",
    description: "Loads the user's CV from a local file (PDF, DOCX, TXT, MD) into Tropiciel, replacing the previous one. The user can also upload it in the app (Ustawienia).",
    inputSchema: { path: z.string().describe("Absolute path to the CV file.") },
  },
  tool(async ({ path: p }: { path: string }) => {
    const cv = await saveCv(path.basename(p), new Uint8Array(fs.readFileSync(p)));
    return `CV wgrane: ${cv.fileName}, ${cv.text.length} znaków. Teraz wyciągnij z niego umiejętności i zapisz je przez update_profile skills.`;
  }),
);

server.registerTool(
  "scan_portals",
  {
    title: "Scan job portals",
    description: "Searches Just Join IT, No Fluff Jobs and Bulldogjob (and LinkedIn's public search, Remotive and Himalayas if enabled) for the profile's keywords and adds offers published since each search last succeeded (default) to the 'new' column, merging duplicates across portals. Takes up to a minute or two.",
    inputSchema: {
      sources: z.array(z.enum(SOURCES)).optional().describe("Only these portals (default: all enabled)."),
      keywords: z.array(z.string()).optional().describe("One-off phrases instead of the profile's."),
      days: z.number().int().min(1).max(30).optional().describe("Look back this many days instead of since each search last succeeded."),
    },
  },
  tool(async (a: { sources?: Job["source"][]; keywords?: string[]; days?: number }) => {
    const r = await scan(a);
    const newest = [...r.newJobs].sort(compareJobs);
    return [
      `Skan od ${r.since.slice(0, 10)}: dodano ${r.added} nowych ofert, odfiltrowano ${r.skipped}.`,
      r.reasons.length ? `Powody: ${r.reasons.map((x) => `${x.reason} ${x.count}`).join(", ")}. Szczegóły: list_skipped.` : "",
      ...r.results.map((s) => `- ${SOURCE_LABEL[s.source]}: znaleziono ${s.found}, nowych ${s.added}${s.error ? ` ⚠ ${s.error}` : ""}`),
      newest.length ? `\nNowe:\n${newest.map((j) => `- ${oneLine(j)}`).join("\n")}` : "",
      newest.length ? "\nOceń je teraz: get_profile, potem get_job + rate_jobs." : "",
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "add_jobs",
  {
    title: "Add offers",
    description: "Adds offers you read yourself: from a screenshot the user sent, pasted text, or LinkedIn / Pracuj.pl / OLX e-mail alerts (read_email for a saved .eml). (For bare links use add_job_links.) Duplicates of cards already on the board are merged and fill in what they lack (real link, description). Offers the profile filters out are skipped unless force is true.",
    inputSchema: {
      jobs: z
        .array(
          z.object({
            title: z.string(),
            company: z.string(),
            url: z.string().url().optional().describe("The offer's link, only if you have it (a screenshot often has none): the card then links to a search for the offer."),
            source: z.enum(SOURCES),
            external_id: z.string().optional().describe("LinkedIn job id (the number in /jobs/view/<id>)."),
            location: z.string().optional(),
            work_mode: z.enum(["remote", "hybrid", "office"]).optional(),
            salary_text: z.string().optional().describe('As written, e.g. "20 000–25 000 PLN brutto / mies." or "150-180 zł/h B2B".'),
            skills: z.array(z.string()).optional(),
            description: z.string().optional(),
            published_at: z.string().optional().describe("ISO date."),
          }),
        )
        .min(1),
      force: z.boolean().optional().describe("Add even if the profile filters would skip it (the user explicitly wants it)."),
    },
  },
  tool(async ({ jobs, force }: { jobs: {
    title: string; company: string; url?: string; source: Job["source"]; external_id?: string; location?: string;
    work_mode?: Job["workMode"]; salary_text?: string; skills?: string[]; description?: string; published_at?: string;
  }[]; force?: boolean }) => {
    const r = await addJobs(
      jobs.map((j) => {
        const salary = j.salary_text ? parseSalaryText(j.salary_text) : undefined;
        const liId = (j.url && linkedInJobId(j.url)) ?? (j.source === "linkedin" && /^\d{6,}$/.test(j.external_id ?? "") ? j.external_id : undefined);
        return {
          title: j.title,
          company: j.company,
          url: liId ? `https://www.linkedin.com/jobs/view/${liId}` : j.url ?? searchLink(j.title, j.company, j.source),
          source: j.source,
          externalId: j.external_id ?? liId,
          location: j.location,
          workMode: j.work_mode,
          seniority: seniorityFrom(j.title),
          salaries: salary ? [salary] : [],
          skills: j.skills,
          description: j.description,
          publishedAt: j.published_at,
        };
      }),
      { force },
    );
    return [
      `Dodano ${r.added.length}, scalono z istniejącymi ${r.merged}, pominięto ${r.skipped.length}.`,
      ...r.added.map((j) => `+ ${oneLine(j)}`),
      ...r.skipped.map((s) => `– ${s.title} @ ${s.company}: ${s.reason}`),
    ].join("\n");
  }),
);

server.registerTool(
  "add_job_links",
  {
    title: "Add offers from links",
    description:
      "Adds offers from links the user pasted: reads each page itself (LinkedIn's public job page, or the job data other portals and career pages embed) – title, company, location, salary, description. Pracuj.pl / theprotocol.it / OLX are not fetched (they block automated requests): ask for a screenshot. Duplicates are merged; offers the profile filters out are skipped unless force is true.",
    inputSchema: {
      urls: z.array(z.string()).min(1).max(20),
      force: z.boolean().optional().describe("Add even if the profile filters would skip them (the user explicitly wants them)."),
    },
  },
  tool(async ({ urls, force }: { urls: string[]; force?: boolean }) => {
    const read: Awaited<ReturnType<typeof offerFromLink>>[] = [];
    for (const [i, url] of [...new Set(urls)].entries()) {
      if (i) await pause(1500); // gentle: one page at a time
      read.push(await offerFromLink(url));
    }
    const found = read.flatMap((x) => (x.ok ? [x.job] : []));
    const failed = read.flatMap((x) => (x.ok ? [] : [x]));
    const r = found.length ? await addJobs(found, { force }) : { added: [], merged: 0, skipped: [] };
    return [
      `Odczytano ${found.length} z ${read.length} linków. Dodano ${r.added.length}, scalono z istniejącymi ${r.merged}, pominięto ${r.skipped.length}.`,
      ...r.added.map((j) => `+ ${oneLine(j)}`),
      ...r.skipped.map((s) => `– ${s.title} @ ${s.company}: ${s.reason}`),
      ...failed.map((f) => `✗ ${f.url}: ${f.reason}`),
    ].join("\n");
  }),
);

server.registerTool(
  "read_email",
  {
    title: "Read a saved e-mail",
    description:
      "Reads one e-mail the user saved as a file (.eml – a LinkedIn / Pracuj.pl / OLX job alert or a message from an employer): sender, date, subject, text and the links in it (LinkedIn offers as job links). Nothing is added by itself: then use add_job_links / add_jobs for offers, log_events for employer replies (without checked_until).",
    inputSchema: { path: z.string().describe("Absolute path to the .eml file.") },
  },
  tool(async ({ path: p }: { path: string }) => {
    if (/\.msg$/i.test(p)) throw new Error("plik .msg (Outlook) nie jest obsługiwany – zapisz wiadomość jako .eml albo wyślij zrzut ekranu");
    const m = parseEmail(new Uint8Array(fs.readFileSync(p)));
    const other = m.links.filter((l) => !m.linkedInJobs.includes(l.url));
    return [
      `Od: ${m.from ?? "?"}`,
      m.to ? `Do: ${m.to}` : "",
      `Data: ${m.date ?? "?"}`,
      `Temat: ${m.subject ?? "(brak)"}`,
      m.linkedInJobs.length ? `\nOferty z LinkedIna (${m.linkedInJobs.length}) – dodaj przez add_job_links:\n${m.linkedInJobs.join("\n")}` : "",
      other.length
        ? `\nInne linki (${other.length}, ✗ = portal blokuje pobieranie, dodaj z treści przez add_jobs):\n${other
            .slice(0, 60)
            .map((l) => `- ${blockedLink(l.url) ? "✗ " : ""}${l.label ? `${l.label}: ` : ""}${l.url}`)
            .join("\n")}`
        : "",
      `\n## Treść\n${m.text.slice(0, 30_000) || "(pusta)"}`,
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "list_jobs",
  {
    title: "List offers",
    description: "Offers on the board, best first (score, stack match, newest). Filter by column, rating, source or text.",
    inputSchema: {
      status: z.array(z.enum(STATUSES)).optional().describe("Columns (default: all except closed)."),
      unrated: z.boolean().optional().describe("Only offers without a fit rating."),
      min_score: z.number().optional(),
      source: z.enum(SOURCES).optional(),
      query: z.string().optional().describe("Text in title, company or skills."),
      limit: z.number().int().min(1).max(200).optional().describe("Default 40."),
    },
  },
  tool(async (a: { status?: Job["status"][]; unrated?: boolean; min_score?: number; source?: Job["source"]; query?: string; limit?: number }) => {
    const q = a.query?.toLowerCase();
    const list = Object.values(readDb().jobs)
      .filter((j) => (a.status ? a.status.includes(j.status) : j.status !== "closed"))
      .filter((j) => !a.unrated || !j.fit)
      .filter((j) => a.min_score == null || (j.fit?.score ?? -1) >= a.min_score)
      .filter((j) => !a.source || j.links.some((l) => l.source === a.source))
      .filter((j) => !q || `${j.title} ${j.company} ${j.skills.join(" ")}`.toLowerCase().includes(q))
      .sort(compareJobs);
    const shown = list.slice(0, a.limit ?? 40);
    if (!shown.length) return "Brak ofert spełniających warunki.";
    const groups = STATUSES.map((s) => [s, shown.filter((j) => j.status === s)] as const).filter(([, js]) => js.length);
    return (
      groups.map(([s, js]) => `## ${STATUS_LABEL[s]} (${js.length})\n${js.map((j) => `- ${oneLine(j)}`).join("\n")}`).join("\n\n") +
      (list.length > shown.length ? `\n\n…i ${list.length - shown.length} więcej (zwiększ limit lub zawęź filtr).` : "")
    );
  }),
);

server.registerTool(
  "get_job",
  {
    title: "Get offer",
    description: "One offer with its full description (fetched from the portal the first time), salary, skills, rating, notes.",
    inputSchema: { job_id: z.string() },
  },
  tool(async ({ job_id }: { job_id: string }) => {
    const job = await jobWithDescription(job_id);
    return jobDetails(job, companyResearch(readDb().companies, job.company));
  }),
);

server.registerTool(
  "rate_jobs",
  {
    title: "Save fit ratings",
    description: "Saves your fit assessment (CV vs offer) for one or more offers; the board shows the score, summary, strengths and gaps. Follow the rating rules in the server instructions.",
    inputSchema: {
      ratings: z
        .array(
          z.object({
            job_id: z.string(),
            score: z.number().min(0).max(100),
            summary: z.string().describe("1–2 sentences in Polish."),
            strengths: z.array(z.string()).describe("What in the CV matches the offer."),
            gaps: z.array(z.string()).describe("What the offer requires that the CV does not show."),
          }),
        )
        .min(1),
    },
  },
  tool(async ({ ratings }: { ratings: Parameters<typeof rateJobs>[0] }) => {
    const jobs = await rateJobs(ratings);
    return `Zapisano ${jobs.length} ocen:\n${jobs.map((j) => `- ${j.fit!.score} ${j.title} @ ${j.company}`).join("\n")}`;
  }),
);

server.registerTool(
  "save_company_research",
  {
    title: "Save company research",
    description:
      "Saves what you found out about an employer (follow the company research rules in the server instructions). Replaces earlier research of that company; the board shows it on every offer from it.",
    inputSchema: {
      name: z.string().describe("Company name as on the offer."),
      summary: z.string().describe("2–4 sentences in Polish: what they do, for whom, how it looks as an employer."),
      kind: z.string().optional().describe('e.g. "produkt", "software house", "body leasing / outsourcing", "agencja rekrutacyjna".'),
      industry: z.string().optional(),
      size: z.string().optional().describe('e.g. "ok. 800 osób w Polsce".'),
      website: z.string().optional(),
      ratings: z
        .array(
          z.object({
            site: z.string(),
            score: z.number(),
            out_of: z.number().describe("Top of the scale, e.g. 5."),
            reviews: z.number().int().optional(),
            url: z.string().optional(),
          }),
        )
        .optional(),
      pros: z.array(z.string()).optional(),
      cons: z.array(z.string()).optional(),
      flags: z.array(z.string()).optional(),
      sources: z.array(z.object({ title: z.string(), url: z.string() })).optional(),
    },
  },
  tool(async (a: {
    name: string;
    summary: string;
    kind?: string;
    industry?: string;
    size?: string;
    website?: string;
    ratings?: { site: string; score: number; out_of: number; reviews?: number; url?: string }[];
    pros?: string[];
    cons?: string[];
    flags?: string[];
    sources?: { title: string; url: string }[];
  }) => {
    const c = await saveCompany({
      name: a.name,
      summary: a.summary,
      kind: a.kind,
      industry: a.industry,
      size: a.size,
      website: a.website,
      ratings: (a.ratings ?? []).map((r) => ({ site: r.site, score: r.score, outOf: r.out_of, reviews: r.reviews, url: r.url })),
      pros: a.pros ?? [],
      cons: a.cons ?? [],
      flags: a.flags ?? [],
      sources: a.sources ?? [],
    });
    return `Zapisano research firmy.\n${companyText(c)}`;
  }),
);

server.registerTool(
  "log_events",
  {
    title: "Log application events",
    description:
      "Records what happened with applications – mostly e-mails from employers found in Gmail – and moves the cards accordingly (follow the Mail rules in the server instructions). Pass checked_until after going through the mailbox.",
    inputSchema: {
      events: z
        .array(
          z.object({
            job_id: z.string(),
            kind: z.enum(["sent", "follow_up", "reply", "interview_invite", "task", "rejection", "offer", "note"]).describe("follow_up = the user sent a reminder."),
            text: z.string().describe("One Polish sentence with the substance."),
            at: z.string().optional().describe("When it happened (the e-mail's date), ISO."),
            date: z.string().optional().describe("Interview date / task deadline, YYYY-MM-DD."),
            time: z.string().optional().describe("HH:MM, only when the message gives it."),
            from: z.string().optional(),
            subject: z.string().optional(),
          }),
        )
        .describe("May be empty when nothing new was found."),
      checked_until: z.string().optional().describe("ISO time up to which the mailbox was checked (usually now)."),
    },
  },
  tool(async ({ events, checked_until }: { events: Parameters<typeof logEvents>[0]; checked_until?: string }) => {
    const jobs = await logEvents(events, checked_until);
    const head = checked_until ? `Skrzynka sprawdzona do ${checked_until.slice(0, 16).replace("T", " ")}.` : "";
    if (!jobs.length) return `${head} Brak nowych zdarzeń.`.trim();
    return `${head}\nZapisano:\n${jobs.map((j) => `- ${oneLine(j)} → ${STATUS_LABEL[j.status]}${j.nextStep ? ` · ${j.nextStep.text}${j.nextStep.date ? ` (${j.nextStep.date}${j.nextStep.time ? ` ${j.nextStep.time}` : ""})` : ""}` : ""}`).join("\n")}${events.some((e) => e.kind === "sent") ? blanksText(jobs) : ""}`.trim();
  }),
);

server.registerTool(
  "save_document",
  {
    title: "Save tailored CV / cover letter / interview prep",
    description:
      "Saves a CV, cover letter or interview preparation (kind prep) for one offer, as Markdown (follow the rules in the server instructions). Replaces the previous version; the board offers PDF and DOCX downloads.",
    inputSchema: {
      job_id: z.string(),
      kind: z.enum(DOC_KINDS),
      markdown: z.string().min(1),
      language: z.enum(["pl", "en"]).optional(),
    },
  },
  tool(async ({ job_id, kind, markdown, language }: { job_id: string; kind: (typeof DOC_KINDS)[number]; markdown: string; language?: "pl" | "en" }) => {
    const job = await saveDocument(job_id, kind, markdown, language, true);
    return [`Zapisano ${DOC_LABEL[kind]} dla „${job.title} @ ${job.company}”. Podgląd i pobieranie: http://127.0.0.1:3100/?job=${job.id}`, kind === "cv" ? checkText(job) : ""].filter(Boolean).join("\n");
  }),
);

server.registerTool(
  "save_application_package",
  {
    title: "Save application package",
    description:
      "Saves everything for one application at once: tailored CV, cover letter, answers to the form's usual questions and a message to the recruiter (Markdown, by the package rules in the server instructions), and moves a picked card to 'Aplikuję'. Documents left out stay as they were.",
    inputSchema: {
      job_id: z.string(),
      cv: z.string().min(1),
      letter: z.string().optional(),
      answers: z.string().optional().describe('"## question" headings with short answers; unknown personal facts as "[do uzupełnienia]".'),
      message: z.string().optional().describe("Short note to the recruiter or hiring manager."),
      cv_variant: z.string().max(40).optional().describe('What this CV puts first, e.g. "nacisk na ludzi".'),
      keywords: z.array(z.string().max(60)).max(25).optional().describe("What the offer asks for, in its own words, 8-15 short terms: also those the CV lacks."),
      language: z.enum(["pl", "en"]).optional(),
    },
  },
  tool(async (a: { job_id: string; cv: string; letter?: string; answers?: string; message?: string; cv_variant?: string; keywords?: string[]; language?: "pl" | "en" }) => {
    const job = await savePackage(a.job_id, { cv: a.cv, letter: a.letter, answers: a.answers, message: a.message }, a.language, a.cv_variant, a.keywords);
    const blanks = [a.cv, a.letter, a.answers, a.message].join("\n").match(/\[do uzupełnienia[^\]]*\]/g)?.length ?? 0;
    return [
      `Pakiet zapisany: „${job.title} @ ${job.company}” → ${STATUS_LABEL[job.status]}. Podgląd, PDF i DOCX: http://127.0.0.1:3100/?job=${job.id}`,
      blanks ? `Pola do uzupełnienia przez użytkownika: ${blanks}. Wymień je w odpowiedzi.` : "",
      checkText(job),
      sameCompanyText(job),
      job.fit?.gaps.length ? `Braki do omówienia z użytkownikiem: ${job.fit.gaps.join("; ")}` : "",
      `Ogłoszenie: ${job.url}`,
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "check_offers",
  {
    title: "Are the offers still up",
    description:
      "Asks Just Join IT, No Fluff Jobs and Bulldogjob whether offers not applied to yet are still published, and fills in expiry dates. Removed ones: new cards are closed as expired, picked ones are marked for the user to decide. Use it before preparing packages. Offers checked in the last 12 hours are skipped; LinkedIn, Pracuj.pl and OLX are never asked.",
    inputSchema: { job_ids: z.array(z.string()).optional().describe("Default: all not applied to yet.") },
  },
  tool(async ({ job_ids }: { job_ids?: string[] }) => {
    const r = await checkOffers(job_ids);
    return [`Sprawdzono: ${r.checked}. Zdjęte z portali: ${r.gone.length}.`, ...r.gone.map((j) => `- ${oneLine(j)}`), r.errors.length ? `Błędy: ${r.errors.join("; ")}` : ""].filter(Boolean).join("\n");
  }),
);

server.registerTool(
  "list_skipped",
  {
    title: "Offers the filters turned away",
    description:
      "Offers the scans of the last 30 days found but the profile's filters turned away, with the reason: to check whether a filter is too strict. restore puts the given ones (by key) on the board despite the filters – only when the user wants them.",
    inputSchema: {
      reason: z.string().optional().describe('Text in the reason, e.g. "umowa", "lokalizacja", "tytuł".'),
      query: z.string().optional().describe("Text in title or company."),
      restore: z.array(z.string()).optional().describe("Keys to put on the board."),
      limit: z.number().int().min(1).max(200).optional().describe("Default 40."),
    },
  },
  tool(async (a: { reason?: string; query?: string; restore?: string[]; limit?: number }) => {
    if (a.restore?.length) {
      const added = await restoreSkipped(a.restore);
      return added.length ? `Dodano na tablicę:\n${added.map((j) => `+ ${oneLine(j)}`).join("\n")}` : "Nie ma takich ofert na liście odfiltrowanych.";
    }
    const all = readSkipped();
    if (!all.length) return "Brak odfiltrowanych ofert (lista powstaje przy skanie).";
    const groups = new Map<string, number>();
    for (const s of all) groups.set(reasonGroup(s.reason), (groups.get(reasonGroup(s.reason)) ?? 0) + 1);
    const q = a.query?.toLowerCase();
    // Off-topic titles are most of the list: shown only when asked for.
    const found = all.filter((s) => (a.reason ? s.reason.toLowerCase().includes(a.reason.toLowerCase()) : q || s.reason !== TITLE_MISMATCH) && (!q || `${s.offer.title} ${s.offer.company}`.toLowerCase().includes(q)));
    const shown = found.slice(0, a.limit ?? 40);
    return [
      `Odfiltrowane: ${[...groups].sort((x, y) => y[1] - x[1]).map(([r, n]) => `${r} ${n}`).join(", ")}`,
      ...shown.map((s) => `- [${s.key}] ${s.offer.title} @ ${s.offer.company} · ${[s.offer.workMode && WORK_MODE_LABEL[s.offer.workMode], s.offer.location, s.offer.salaries?.[0] && formatSalary(s.offer.salaries[0])].filter(Boolean).join(", ")} · ${s.reason} · ${s.offer.url}`),
      found.length > shown.length ? `…i ${found.length - shown.length} więcej.` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "save_target_companies",
  {
    title: "Target companies",
    description:
      "The employers the user wants to work for. companies adds or updates them (career pages in Greenhouse, Lever and Ashby are then read by the scan), checked marks pages you or the user just looked through, remove takes companies off the list. Only companies the user named or agreed to.",
    inputSchema: {
      companies: z.array(z.object({ name: z.string(), careers_url: z.string().url().optional(), note: z.string().optional() })).optional(),
      checked: z.array(z.string()).optional().describe("Company names."),
      remove: z.array(z.string()).optional().describe("Company names."),
    },
  },
  tool(async (a: { companies?: { name: string; careers_url?: string; note?: string }[]; checked?: string[]; remove?: string[] }) => {
    const now = new Date().toISOString();
    const same = (x: string, y: string) => x.trim().toLowerCase() === y.trim().toLowerCase();
    const p = await updateProfile((p) => {
      let list = (p.targetCompanies ?? []).filter((t) => !a.remove?.some((n) => same(n, t.name)));
      for (const c of a.companies ?? []) {
        const old = list.find((t) => same(t.name, c.name));
        const next = { ...old, name: old?.name ?? c.name.trim(), careersUrl: c.careers_url ?? old?.careersUrl, note: c.note ?? old?.note };
        list = old ? list.map((t) => (t === old ? next : t)) : [...list, next];
      }
      p.targetCompanies = list.map((t) => (a.checked?.some((n) => same(n, t.name)) ? { ...t, checkedAt: now } : t));
    });
    const list = p.targetCompanies ?? [];
    return list.length
      ? `Firmy docelowe (${list.length}):\n${list.map((t) => `- ${t.name}: ${t.careersUrl ?? "brak linku"}${careersApi(t.careersUrl) ? " · skan automatyczny" : t.checkedAt ? ` · sprawdzona ${t.checkedAt.slice(0, 10)}` : " · do sprawdzenia"}`).join("\n")}`
      : "Lista firm docelowych jest pusta.";
  }),
);

server.registerTool(
  "get_document",
  {
    title: "Get tailored document",
    description: "The current Markdown of a tailored CV or cover letter (the user may have edited it on the board) – read it before revising.",
    inputSchema: {
      job_id: z.string(),
      kind: z.enum(DOC_KINDS),
      sent: z.boolean().optional().describe("The version that went out with the application, e.g. to prepare for the interview."),
    },
  },
  tool(async ({ job_id, kind, sent }: { job_id: string; kind: (typeof DOC_KINDS)[number]; sent?: boolean }) => {
    const job = jobIn(readDb(), job_id);
    if (!job) throw new Error(`Nie ma oferty o id "${job_id}".`);
    const doc = (sent ? job.sent?.documents : job.documents)?.[kind];
    return doc ? `${DOC_LABEL[kind]} (zmieniony ${doc.updatedAt.slice(0, 16).replace("T", " ")}):\n\n${doc.markdown}` : `Brak dokumentu ${DOC_LABEL[kind]} dla tej oferty.`;
  }),
);

server.registerTool(
  "compare_pay",
  {
    title: "Compare pay (UoP vs B2B)",
    description:
      "What is left per month ('na rękę', 2026 rules) from a UoP gross salary and/or a B2B invoice, for every B2B tax form with the user's settings, plus the invoice equal to the UoP salary. Use it for salary questions and negotiations; mention it is an estimate without reliefs.",
    inputSchema: {
      uop_gross: z.number().optional().describe("Monthly gross on an employment contract."),
      b2b_invoice: z.number().optional().describe("Monthly invoice net of VAT (hourly rate × 168)."),
    },
  },
  tool(async ({ uop_gross, b2b_invoice }: { uop_gross?: number; b2b_invoice?: number }) => {
    const profile = readProfile();
    const s = paySettings(profile.pay);
    const zl = (v: number) => `${Math.round(v).toLocaleString("pl-PL")} zł`;
    const lines: string[] = [`Ustawienia B2B: ${payText(s)}`];
    if (uop_gross) {
      const u = uopNet(uop_gross, { commuting: profile.pay?.commuting });
      lines.push(`UoP ${zl(uop_gross)} brutto → ${zl(u.net)} na rękę (${u.parts.map((x) => `${x.label} ${zl(x.amount)}`).join(", ")})`);
      lines.push(`Równoważna faktura B2B (${TAX_FORM_LABEL[s.form]}): ${zl(b2bEquivalent(uop_gross, s))} netto / mies.`);
    }
    if (b2b_invoice) {
      for (const form of ["ryczalt", "liniowy", "skala"] as const) {
        const r = b2bNet(b2b_invoice, { ...s, form });
        lines.push(`B2B ${zl(b2b_invoice)} · ${TAX_FORM_LABEL[form]}${form === "ryczalt" ? ` ${s.ryczaltRate}%` : ""} → ${zl(r.net)} na rękę (${r.parts.filter((x) => x.amount > 0).map((x) => `${x.label} ${zl(x.amount)}`).join(", ")})`);
      }
    }
    if (!uop_gross && !b2b_invoice) throw new Error("Podaj uop_gross albo b2b_invoice.");
    lines.push("Szacunek wg przepisów 2026, bez ulg (IP Box, dla młodych), PPK i wspólnego rozliczenia.");
    return lines.join("\n");
  }),
);

server.registerTool(
  "get_market_insights",
  {
    title: "Market insights",
    description:
      "What the collected offers say: salary medians and quartiles by level (B2B net, UoP gross, monthly PLN), the most requested skills and whether the CV shows them, the gaps Claude's ratings name most often, and results per source.",
    inputSchema: { days: z.number().int().min(0).optional().describe("Window in days (default 90; 0 = everything).") },
  },
  tool(async ({ days }: { days?: number }) => {
    const profile = readProfile();
    const ins = computeInsights(Object.values(readDb().jobs), profile, { days: days ?? 90 });
    if (!ins.total) return "Brak ofert w tym okresie.";
    const k = (v: number) => `${Math.round(v / 100) / 10}k`;
    const lvl = (s: string) => (s === "all" ? "wszystkie" : SENIORITY_LABEL[s as keyof typeof SENIORITY_LABEL]);
    return [
      `Okno: ${ins.days ? `${ins.days} dni` : "wszystko"} · ofert ${ins.total} (z widełkami ${ins.withSalary}, ocenionych ${ins.rated}${ins.avgFit != null ? `, śr. ocena ${ins.avgFit}` : ""})`,
      profile.minMonthlyPln ? `Oczekiwanie użytkownika: min ${k(profile.minMonthlyPln)} / mies.` : "",
      "\nWidełki (PLN / mies., środek przedziału; mediana [25.–75. percentyl], liczba ofert):",
      ...ins.salary.map((b) => `- ${b.contract === "b2b" ? "B2B netto" : "UoP brutto"} · ${lvl(b.seniority)}: ${k(b.median)} [${k(b.p25)}–${k(b.p75)}], n=${b.n}`),
      "\nNajczęściej wymagane (udział ofert; ✓ = jest w CV/profilu):",
      ...ins.skills.slice(0, 20).map((s) => `- ${s.inCv ? "✓" : "✗"} ${s.name}: ${Math.round(s.share * 100)}% (${s.count})`),
      ins.gaps.length ? `\nNajczęstsze braki w ocenach: ${ins.gaps.map((g) => `${g.text} (${g.count}×)`).join(", ")}` : "",
      "\nŹródła (oferty / ocenione / śr. ocena / 65+ / wybrane / wysłane / odpowiedzi / rozmowy):",
      ...ins.sources.map((s) => `- ${SOURCE_LABEL[s.source]}: ${s.offers} / ${s.rated} / ${s.avgFit ?? "–"} / ${s.good} / ${s.picked} / ${s.applied} / ${s.answered} / ${s.interviews}`),
      ins.dismissed.length ? `\nPowody odrzucenia ofert przez użytkownika: ${ins.dismissed.map((d) => `${DISMISS_LABEL[d.reason]} ${d.count}`).join(", ")}` : "",
      funnelText(),
      learningText(readDb().learningPlan),
      "\nTylko oferty zebrane przez Tropiciela (frazy i filtry użytkownika) – nie cały rynek. Wykresy: http://127.0.0.1:3100/insights",
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "refilter_inbox",
  {
    title: "Re-filter the inbox",
    description:
      "Checks the new offers against the current filters (search phrases in the title or skill tags, contract, level, work mode and cities, salary) – e.g. after the user changed the profile. Without apply it lists what does not fit; with apply it removes those offers (only untouched scan results: no star, notes, history or documents). Ask the user before apply.",
    inputSchema: { apply: z.boolean().optional().describe("Remove them (default: only list).") },
  },
  tool(async ({ apply }: { apply?: boolean }) => {
    const found = await refilterInbox(!!apply);
    if (!found.length) return "Wszystkie nowe oferty pasują do obecnych filtrów.";
    return [
      `${apply ? "Usunięto" : "Nie pasuje do filtrów"}: ${found.length} nowych ofert.`,
      ...found.slice(0, 60).map(({ job, reason }) => `- ${job.title} @ ${job.company}: ${reason}`),
      found.length > 60 ? `…i ${found.length - 60} więcej.` : "",
      apply ? "" : "Usunąć je? (refilter_inbox apply: true – po zgodzie użytkownika)",
    ]
      .filter(Boolean)
      .join("\n");
  }),
);

server.registerTool(
  "save_learning_plan",
  {
    title: "Save learning plan",
    description:
      "Saves the learning plan shown on the Market page: 3–5 skills from the recurring gaps, each with why, a small project that proves it in the CV, effort and resources (follow the learning plan rules in the server instructions). Replaces the previous plan; items the user ticked off stay ticked off.",
    inputSchema: {
      items: z
        .array(
          z.object({
            skill: z.string(),
            why: z.string().describe("Polish, with numbers from get_market_insights."),
            project: z.string().describe("Polish: what to build and which part shows the skill."),
            effort: z.string().optional().describe('e.g. "weekend", "2–3 tygodnie".'),
            resources: z.array(z.object({ title: z.string(), url: z.string().url() })).optional(),
          }),
        )
        .min(1)
        .max(8),
      based_on: z.string().optional().describe('e.g. "38 ocenionych ofert z 90 dni".'),
    },
  },
  tool(async ({ items, based_on }: { items: { skill: string; why: string; project: string; effort?: string; resources?: { title: string; url: string }[] }[]; based_on?: string }) => {
    const plan = await saveLearningPlan(
      items.map((i) => ({ ...i, resources: i.resources ?? [] })),
      based_on,
    );
    return `Zapisano plan nauki (${plan.items.length}).${learningText(plan)}\nNa tablicy: http://127.0.0.1:3100/insights`;
  }),
);

server.registerTool(
  "update_job",
  {
    title: "Update offers",
    description:
      "Moves offers between columns and edits their notes, star, next step, contact person and application channel. Several job_ids get the same change (e.g. close many as not_for_me).",
    inputSchema: {
      job_ids: z.array(z.string()).min(1),
      status: z.enum(STATUSES).optional(),
      closed_reason: z.enum(CLOSED_REASONS).optional().describe("With status closed."),
      dismiss_reason: z.enum(DISMISS_REASONS).optional().describe("With closed / not_for_me: why, when the user says it."),
      contact: z
        .object({ name: z.string().optional(), role: z.string().optional(), email: z.string().optional(), phone: z.string().optional(), linkedin: z.string().optional() })
        .nullable()
        .optional()
        .describe("The recruiter or hiring manager; given fields are merged with the known ones, null clears."),
      channel: z.enum(CHANNELS).optional().describe("How the application went out."),
      notes: z.string().optional().describe("Replaces the notes; empty clears them."),
      starred: z.boolean().optional(),
      next_step: z
        .object({ text: z.string(), date: z.string().optional().describe("YYYY-MM-DD"), time: z.string().optional().describe("HH:MM") })
        .nullable()
        .optional()
        .describe("Replaces the nearest step (a later one planned beside it stays); null clears it."),
      add_step: z
        .object({ text: z.string(), date: z.string().describe("YYYY-MM-DD"), time: z.string().optional().describe("HH:MM"), kind: z.enum(["interview", "task"]).optional() })
        .optional()
        .describe("One more date beside those planned: a second interview, a task due after the interview."),
      applied_at: z.string().optional().describe("YYYY-MM-DD, when the application was sent."),
      offered: z
        .object({ monthly: z.number().positive().describe("Monthly PLN: B2B net (hourly × 168) or UoP gross."), contract: z.enum(["b2b", "uop"]) })
        .nullable()
        .optional()
        .describe("What the company proposed; null clears it. Used by the negotiation section."),
      decide_by: z.string().nullable().optional().describe("YYYY-MM-DD, the day the company expects an answer to its offer; null clears it."),
      reject_reason: z.enum(REJECT_REASONS).nullable().optional().describe("Why the company said no, only when it told (silent = it gave no reason)."),
    },
  },
  tool(async (a: {
    job_ids: string[];
    status?: Job["status"];
    closed_reason?: Job["closedReason"];
    dismiss_reason?: DismissReason;
    contact?: Contact | null;
    channel?: Channel;
    notes?: string;
    starred?: boolean;
    next_step?: { text: string; date?: string; time?: string } | null;
    add_step?: { text: string; date: string; time?: string; kind?: "interview" | "task" };
    applied_at?: string;
    offered?: Job["offered"] | null;
    decide_by?: string | null;
    reject_reason?: RejectReason | null;
  }) => {
    const jobs = await patchJobs(a.job_ids, {
      status: a.status,
      closedReason: a.closed_reason,
      dismissReason: a.dismiss_reason,
      contact: a.contact,
      channel: a.channel,
      notes: a.notes,
      starred: a.starred,
      nextStep: a.next_step,
      addStep: a.add_step,
      appliedAt: a.applied_at,
      offered: a.offered,
      decideBy: a.decide_by,
      rejectReason: a.reject_reason,
    });
    return `Zaktualizowano:\n${jobs.map((j) => `- ${oneLine(j)} → ${STATUS_LABEL[j.status]}`).join("\n")}${a.status === "applied" ? blanksText(jobs) : ""}`;
  }),
);

await server.connect(new StdioServerTransport());
