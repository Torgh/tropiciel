"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { agoTime, localDay, newOffers, plural } from "@/lib/format";
import { computeFunnel } from "@/lib/insights";
import { runProblems } from "@/lib/digest";
import { ACTIVE, compareJobs, techMatch, type Todo } from "@/lib/jobs";
import { bestOnHand, formatOnHand, onHandRange, type B2bSettings } from "@/lib/pay";
import { dayPlan, dueLabel, URGENCY, type PlanItem } from "@/lib/plan";
import { formatSalary } from "@/lib/salary";
import { STATUS_LABEL, WEEKLY_GOAL, WORK_MODE_LABEL, type Job, type Status } from "@/lib/types";
import type { BoardData } from "@/lib/view";
import { api, type JobUpdate } from "./api";
import { DemoBanner } from "./DemoData";
import type { AppTab } from "./Nav";
import { SentButton } from "./SentButton";
import { TailorButton } from "./Tailor";
import { CopyPrompt, Icon, ScoreRing, type IconName } from "./ui";

const TODO_LOOK: Record<Todo["kind"], { icon: IconName; tone: string; action: string }> = {
  next_step: { icon: "calendar", tone: "info", action: "Otwórz" },
  interview_prep: { icon: "target", tone: "info", action: "Przygotowanie" },
  follow_up: { icon: "mail", tone: "warn", action: "Szkic follow-upu" },
  expiring: { icon: "clock", tone: "bad", action: "Zobacz" },
  stuck: { icon: "clock", tone: "warn", action: "Otwórz" },
  debrief: { icon: "calendar", tone: "warn", action: "Zapisz wynik" },
  research: { icon: "building", tone: "calm", action: "Otwórz" },
  decide: { icon: "calendar", tone: "warn", action: "Porównaj oferty" },
  outdated_cv: { icon: "refresh", tone: "warn", action: "Otwórz" },
  outdated_fit: { icon: "refresh", tone: "calm", action: "Zobacz" },
};

interface Task {
  key: string;
  /** The offer whose name opens its card. */
  jobId?: string;
  /** An application from the queue: "Wyślij" and a quiet way to tick it off. */
  send?: Job;
  /** One line for several offers: each name opens its card. */
  people?: Job[];
  icon: IconName;
  tone: string;
  title: string;
  sub?: string;
  action?: string;
  onAct?: () => void;
  links?: { label: string; url: string }[];
  /** A request to copy into Claude instead of an action here. */
  prompt?: string;
}

const TARGETS_PROMPT =
  "Zaproponuj 20-30 firm docelowych do Tropiciela na podstawie mojego CV i profilu: sprawdź w sieci, że zatrudniają na takie role, podaj powód i stronę kariery (najlepiej Greenhouse, Lever albo Ashby). Zapisz tylko te, które zatwierdzę."

/** Entries shown at once under the first one; the others wait behind a button. */
const NEXT_SHOWN = 3;

/** The start screen: what to do today, the best new offers to decide on, and where things stand. */
export function Today({
  data,
  pay,
  onboarding,
  onOpen,
  onTab,
  onUpdate,
  onReload,
}: {
  data: BoardData;
  pay: B2bSettings;
  onboarding?: React.ReactNode;
  onOpen: (id: string) => void;
  onTab: (t: AppTab) => void;
  onUpdate: (ids: string[], patch: JobUpdate, undoLabel?: string) => void;
  onReload: () => void;
}) {
  // From the data, not from when the page was opened: it may stay open overnight.
  const now = Date.parse(data.now);
  const [showRest, setShowRest] = useState(false);
  const jobs = data.jobs;
  const router = useRouter();
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const fresh = jobs.filter((j) => j.status === "new");
  const unrated = fresh.filter((j) => !j.fit).length;
  const demo = jobs.filter((j) => j.demo).length;

  const plan = dayPlan(data);
  const today = localDay(new Date(now));
  const toTask = (x: PlanItem): Task => {
    switch (x.type) {
      case "todo": {
        const look = TODO_LOOK[x.todo.kind];
        const j = byId.get(x.todo.jobId);
        const d = x.todo.date;
        const when = d && (x.todo.kind === "debrief" ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : dueLabel(d, today));
        // An overdue title says so already: how long goes to the second line.
        const late = !!d && d < today && x.todo.kind !== "debrief";
        return {
          key: x.key,
          icon: look.icon,
          tone: late ? "bad" : look.tone,
          title: x.todo.short + (when && !late ? ` · ${when}` : ""),
          sub: [j?.title, j?.company, late && when].filter(Boolean).join(" · "),
          action: look.action,
          onAct: () => (x.todo.kind === "decide" ? router.push("/offers") : onOpen(x.todo.jobId)),
        };
      }
      case "followUps": {
        const n = x.jobIds.length;
        return { key: x.key, icon: "mail", tone: "warn", title: `Przypomnij się w ${n} firmach, które milczą`, people: x.jobIds.map((id) => byId.get(id)!).filter(Boolean) };
      }
      case "send": {
        const j = byId.get(x.item.jobId)!;
        return { key: x.key, icon: "send", tone: x.item.ready ? "good" : "calm", title: `Wyślij aplikację: ${j.title}`, sub: [j.company, ...x.item.why, !x.item.ready && "brak dopasowanego CV"].filter(Boolean).join(" · "), send: j };
      }
      case "hot": {
        const j = byId.get(x.jobId)!;
        return {
          key: x.key,
          icon: "sparkle",
          tone: "warn",
          title: `Świeża i dobra: ${j.title}`,
          sub: [j.company, j.fit && `ocena ${j.fit.score}`, "aplikuj dziś, zanim zbierze się kolejka"].filter(Boolean).join(" · "),
          action: "Zobacz",
          onAct: () => onOpen(j.id),
        };
      }
      case "inbox": {
        const ready = fresh.filter((j) => j.documents?.cv).length;
        const good = fresh.filter((j) => (j.fit?.score ?? 0) >= 65).length;
        return {
          key: x.key,
          icon: "sparkle",
          tone: "good",
          title: `Zdecyduj o ${fresh.length} ${fresh.length === 1 ? "nowej ofercie" : "nowych ofertach"}`,
          sub: ready
            ? `${ready} z gotowym CV${unrated ? `, ${unrated} bez oceny` : ""}`
            : unrated
              ? `${unrated} bez oceny, napisz w Claude „oceń nowe oferty w Tropicielu”`
              : good
                ? `${good} z oceną 65+`
                : "Wszystkie ocenione",
          action: "Otwórz Skrzynkę",
          onAct: () => onTab("inbox"),
        };
      }
      case "targets": {
        const { targets } = x;
        return {
          key: x.key,
          icon: "building",
          tone: "info",
          title: targets.length === 1 ? `Sprawdź stronę kariery: ${targets[0].name}` : `Sprawdź strony kariery firm docelowych (${targets.length})`,
          sub: targets.map((t) => t.name).join(", "),
          action: "Sprawdzone",
          onAct: async () => {
            await api("/api/targets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ names: targets.map((t) => t.name) }) }).catch(() => undefined);
            onReload();
          },
          links: targets.filter((t) => /^https?:\/\//i.test(t.careersUrl ?? "")).map((t) => ({ label: t.name, url: t.careersUrl! })),
        };
      }
      // Applications sent straight to chosen employers answer more often than a portal's list, so an empty list is worth a line.
      case "noTargets":
        return {
          key: x.key,
          icon: "target",
          tone: "calm",
          title: "Wybierz 20-30 firm, w których chcesz pracować",
          sub: "Skan będzie pilnował ich stron kariery. Claude zaproponuje listę, a Ty ją zatwierdzisz.",
          prompt: TARGETS_PROMPT,
        };
      // Research is Claude's job: one line for all the companies.
      case "research": {
        const names = x.jobIds.map((id) => byId.get(id)?.company).filter(Boolean);
        return {
          key: x.key,
          icon: "building",
          tone: "calm",
          title: names.length === 1 ? `Claude sprawdzi firmę ${names[0]}` : `Claude sprawdzi ${names.length} ${plural(names.length, "firmę", "firmy", "firm")}`,
          sub: `${names.length > 1 ? `${names.join(", ")}: ` : ""}przy najbliższym „co nowego w Tropicielu?” (opinie, czym się zajmują)`,
        };
      }
    }
  };
  const first = plan[0] && plan[0].urgency < URGENCY.calm ? toTask(plan[0]) : undefined;
  const others = plan.slice(first ? 1 : 0);
  // Only what is due comes right after; a single leftover is not worth a button.
  const due = others.filter((x) => x.urgency < URGENCY.sorting).slice(0, NEXT_SHOWN);
  const rest = others.filter((x) => !due.includes(x));
  const waiting = plan.flatMap((x) => (x.type === "send" && !x.item.ready ? [byId.get(x.item.jobId)!] : []));
  const row = (x: PlanItem) => <TaskRow key={x.key} task={toTask(x)} onOpen={onOpen} onUpdate={onUpdate} />;

  const best = [...fresh].sort(compareJobs).slice(0, 3);
  const date = new Date(now).toLocaleDateString("pl-PL", { weekday: "long", day: "numeric", month: "long" });
  const headline = first ? "Od czego zacząć" : "Na dziś nic pilnego";
  const last = data.lastScan;
  const problems = runProblems(last, data.morning, now);

  return (
    <div className="today-page">
      <div className="today-wrap">
        <p className="today-date">{date.charAt(0).toUpperCase() + date.slice(1)}</p>
        <h1 className="today-title">{headline}</h1>
        <p className="today-sub">
          {last ? `Ostatni skan ${agoTime(last.at)}: ${newOffers(last.added)}. ` : "Jeszcze nie było skanu. "}
          {data.mailCheckedAt
            ? `Odpowiedzi z Gmaila sprawdzone ${agoTime(data.mailCheckedAt)}.`
            : "Oferty z LinkedIn, Pracuj.pl i OLX oraz odpowiedzi pracodawców: wyślij w Claude zrzut ekranu, link albo zapisany e-mail (.eml)."}
          {!!last?.nearby && (
            <>
              {" "}
              <Link href="/skipped">Oferty w Twoim mieście odrzucone przez tryb pracy: {last.nearby}</Link>.
            </>
          )}
        </p>

        {problems.length > 0 && (
          <div className="notice bad" role="status">
            Ostatni skan miał problem, części ofert może brakować. {problems.slice(0, 3).join("; ")}
          </div>
        )}

        {demo > 0 && <DemoBanner count={demo} onRemoved={onReload} />}

        {onboarding}

        <div className="today-grid">
          <div className="today-main">
            {first && (
              <section className="panel tasks first-task" aria-label="Pierwszy krok">
                <TaskRow task={first} onOpen={onOpen} onUpdate={onUpdate} main />
              </section>
            )}

            {others.length > 0 && (
              <section className="panel tasks" aria-labelledby="tasks-h">
                <div className="section-head">
                  <h2 id="tasks-h" className="eyebrow">
                    {due.length ? "Potem" : "Gdy masz chwilę"}
                  </h2>
                  {waiting.length > 0 && <TailorButton jobs={waiting} label={waiting.length === 1 ? `Dopasuj CV: ${waiting[0].company}` : `Dopasuj CV do wszystkich (${waiting.length})`} />}
                </div>
                {due.map(row)}
                {rest.length > 1 && (
                  <button className="task-more" aria-expanded={showRest} onClick={() => setShowRest((v) => !v)}>
                    {showRest ? "Zwiń resztę" : `Pokaż resztę (${rest.length})`}
                  </button>
                )}
                {(showRest || rest.length === 1) && rest.map(row)}
              </section>
            )}

            {best.length > 0 && (
              <section aria-labelledby="best-h">
                <div className="section-head">
                  <h2 id="best-h">Najlepsze nowe oferty</h2>
                  <button className="link" onClick={() => onTab("inbox")}>
                    Wszystkie w Skrzynce ({fresh.length}) →
                  </button>
                </div>
                <div className="offer-cards">
                  {best.map((j) => (
                    <OfferCard key={j.id} job={j} pay={pay} onOpen={() => onOpen(j.id)} onUpdate={onUpdate} />
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="today-side">
            <FlowPanel jobs={jobs} onTab={onTab} />
            <WeekPanel jobs={jobs} now={now} goal={data.profile.weeklyGoal ?? WEEKLY_GOAL} />
            <LearnPanel plan={data.learningPlan} />
          </aside>
        </div>
      </div>
    </div>
  );
}

/** One entry of the day. `main` is the first step: larger, with a filled button. */
function TaskRow({ task: t, main, onOpen, onUpdate }: { task: Task; main?: boolean; onOpen: (id: string) => void; onUpdate: (ids: string[], patch: JobUpdate, undoLabel?: string) => void }) {
  const send = t.send;
  return (
    <div className="task">
      <span className={`task-icon ${t.tone}`}>
        <Icon name={t.icon} size={20} />
      </span>
      <div className="task-text">
        <div className="task-title">{t.title}</div>
        {t.links?.length ? (
          <div className="task-sub task-links">
            {t.links.map((l) => (
              <a key={l.url} href={l.url} target="_blank" rel="noreferrer">
                {l.label}
              </a>
            ))}
          </div>
        ) : t.people ? (
          <div className="task-sub task-links">
            {t.people.map((j) => (
              <button key={j.id} className="link" onClick={() => onOpen(j.id)} title={j.title}>
                {j.company}
              </button>
            ))}
          </div>
        ) : (
          t.sub && <div className="task-sub">{t.sub}</div>
        )}
        {send && (
          <div className="task-sub task-links">
            <button className="link" onClick={() => onOpen(send.id)}>
              Szczegóły oferty
            </button>
            <SentButton quiet job={send} onSent={() => onUpdate([send.id], { status: "applied", appliedAt: localDay() }, "Zapisano jako wysłane")} />
          </div>
        )}
      </div>
      {t.prompt && <CopyPrompt text={t.prompt} />}
      {send && (
        <Link className={`btn${main ? " primary" : ""}`} href={`/send?id=${send.id}`}>
          Wyślij
        </Link>
      )}
      {t.action && (
        <button className={`btn${main ? " primary" : ""}`} onClick={t.onAct}>
          {t.action}
        </button>
      )}
    </div>
  );
}

function OfferCard({ job, pay, onOpen, onUpdate }: { job: Job; pay: B2bSettings; onOpen: () => void; onUpdate: (ids: string[], patch: JobUpdate, undoLabel?: string) => void }) {
  const net = bestOnHand(job.salaries, pay);
  const sal = job.salaries.find((s) => onHandRange(s, pay)) ?? job.salaries[0];
  const place = job.workMode === "remote" ? WORK_MODE_LABEL.remote : [job.workMode && WORK_MODE_LABEL[job.workMode], job.location].filter(Boolean).join(" · ");
  return (
    <article className="offer-card">
      <div className="offer-top">
        <ScoreRing fit={job.fit} stack={techMatch(job)} size={48} />
        <div className="offer-head">
          <button className="offer-title" onClick={onOpen}>
            {job.title}
          </button>
          <div className="offer-sub">
            {job.company}
            {place && ` · ${place}`}
          </div>
        </div>
      </div>
      <div>
        {net != null ? (
          <div className="offer-net">
            {formatOnHand({ max: net }).replace(" na rękę", "")} <span>na rękę / mies.</span>
          </div>
        ) : (
          <div className="offer-net muted">Widełki nie podane</div>
        )}
        {sal && <div className="offer-gross">{formatSalary({ ...sal, monthlyPln: undefined })}</div>}
      </div>
      {job.documents?.cv && <span className="ready-tag">CV gotowe do przejrzenia</span>}
      <p className="offer-why">{job.fit ? job.fit.summary : techMatch(job) != null ? `Jeszcze bez oceny · ${techMatch(job)}% technologii z Twojego CV.` : "Jeszcze bez oceny."}</p>
      {job.skills.length > 0 && (
        <div className="chips">
          {job.skills.slice(0, 4).map((s) => (
            <span key={s} className="chip">
              {s}
            </span>
          ))}
        </div>
      )}
      <div className="offer-actions">
        <button className="btn yes" onClick={() => onUpdate([job.id], { status: "interesting" }, "Przeniesiono do Ciekawe")}>
          Ciekawe
        </button>
        <button className="btn" onClick={() => onUpdate([job.id], { status: "closed", closedReason: "not_for_me" }, "Odrzucono")}>
          Nie dla mnie
        </button>
      </div>
    </article>
  );
}

const FLOW: Status[] = ["interesting", "applying", "applied", "interview", "offer"];

function FlowPanel({ jobs, onTab }: { jobs: Job[]; onTab: (t: AppTab) => void }) {
  const counts = FLOW.map((s) => ({ s, n: jobs.filter((j) => j.status === s).length }));
  const max = Math.max(1, ...counts.map((c) => c.n));
  const total = jobs.filter((j) => ACTIVE.includes(j.status)).length;
  return (
    <section className="panel side" aria-labelledby="flow-h">
      <div className="section-head">
        <h2 id="flow-h">W toku</h2>
        <button className="link" onClick={() => onTab("pipeline")}>
          Pipeline →
        </button>
      </div>
      {total ? (
        <div className="flow">
          {counts.map(({ s, n }) => (
            <div key={s} className="flow-row">
              <span>{STATUS_LABEL[s]}</span>
              <span className="flow-track">
                <span style={{ width: `${(n / max) * 100}%` }} />
              </span>
              <b>{n}</b>
            </div>
          ))}
        </div>
      ) : (
        <p className="muted small">Nic jeszcze nie jest w toku – oznacz ciekawe oferty w Skrzynce.</p>
      )}
    </section>
  );
}

function WeekPanel({ jobs, now, goal }: { jobs: Job[]; now: number; goal: number }) {
  const f = computeFunnel(jobs, now);
  const sent = f.weekly.at(-1)!.applied;
  const applied = f.stages.find((s) => s.key === "applied")!.count;
  return (
    <section className="panel side" aria-labelledby="week-h">
      <h2 id="week-h">Ten tydzień</h2>
      <div className="week">
        <div>
          <b>
            {sent} z {goal}
          </b>
          <span>{sent >= goal ? "cel osiągnięty" : "wysłane aplikacje"}</span>
        </div>
        <div>
          <b>{f.interviewRate != null ? `${Math.round(f.interviewRate * 100)}%` : "–"}</b>
          <span>rozmów z {applied || "wysłanych"}</span>
        </div>
      </div>
      <div className="flow-track wide" role="progressbar" aria-label="Cel tygodnia" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(sent, goal)}>
        <span style={{ width: `${Math.min(100, (sent / Math.max(1, goal)) * 100)}%` }} />
      </div>
      {f.responseRate != null && (
        <p className="muted small">
          Odpowiedzi: {Math.round(f.responseRate * 100)}%{f.rejected ? `, w tym odmowy bez rozmowy: ${f.rejected}` : ""}
        </p>
      )}
    </section>
  );
}

function LearnPanel({ plan }: { plan?: BoardData["learningPlan"] }) {
  const items = plan?.items ?? [];
  const next = items.find((i) => !i.done);
  const done = items.filter((i) => i.done).length;
  return (
    <section className="panel side" aria-labelledby="learn-h">
      <div className="section-head">
        <h2 id="learn-h">Plan nauki</h2>
        <Link href="/insights" className="small">
          Rynek →
        </Link>
      </div>
      {!items.length ? (
        <p className="muted small">Gdy Claude oceni kilkanaście ofert, napisz „zrób plan nauki z braków w Tropicielu”.</p>
      ) : next ? (
        <>
          <p className="learn-next">Następne: {next.skill}</p>
          <p className="muted small">{next.project}</p>
          <div className="flow-track wide">
            <span style={{ width: `${(done / items.length) * 100}%` }} />
          </div>
          <p className="muted small">
            {done} z {items.length} zrobione
          </p>
        </>
      ) : (
        <p className="muted small">Cały plan zrobiony – poproś Claude o nowy.</p>
      )}
    </section>
  );
}
