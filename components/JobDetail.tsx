"use client";

import { useEffect, useMemo, useState } from "react";
import { followUpState } from "@/lib/followup";
import { ago, localDay } from "@/lib/format";
import { ACTIVE, companyResearch, matchedSkills, staleness, type SkillSource, techMatch } from "@/lib/jobs";
import { formatOnHand, onHandRange, type B2bSettings } from "@/lib/pay";
import { formatSalary } from "@/lib/salary";
import { sameStep } from "@/lib/steps";
import {
  CHANNEL_LABEL,
  CHANNELS,
  CLOSED_LABEL,
  CLOSED_REASONS,
  DISMISS_LABEL,
  DISMISS_REASONS,
  SENIORITY_LABEL,
  SOURCE_LABEL,
  STATUS_LABEL,
  STATUSES,
  VERDICT_LABEL,
  WORK_MODE_LABEL,
  type Channel,
  type ClosedReason,
  type CompanyInfo,
  type DismissReason,
  type Job,
  REJECT_LABEL,
  REJECT_REASONS,
  type RejectReason,
  type Status,
} from "@/lib/types";
import { api, type JobUpdate } from "./api";
import { Documents, Timeline } from "./Application";
import { ContactBox } from "./ContactBox";
import { DecideBy } from "./DecideBy";
import { FollowUp } from "./FollowUp";
import { NegotiationBox } from "./Negotiation";
import { SameCompany } from "./SameCompany";
import { SentButton } from "./SentButton";
import { StageLead, type CardSection } from "./StageLead";
import { TailorButton } from "./Tailor";
import { Kbd, Logo, ScoreRing } from "./ui";

type DetailTab = "fit" | "offer" | "company" | "app";
const TABS: { id: DetailTab; label: string }[] = [
  { id: "fit", label: "Dopasowanie" },
  { id: "offer", label: "Oferta" },
  { id: "company", label: "Firma" },
  { id: "app", label: "Aplikacja" },
];

/** Sections of the application tab that a stage puts first. */
const FIRST: Partial<Record<Status, string[]>> = {
  applied: ["followup", "steps", "contact"],
  interview: ["steps", "documents", "followup", "contact"],
  offer: ["negotiation", "steps"],
};

interface Props {
  job: Job;
  /** The whole board, for other applications to this company. */
  jobs: Job[];
  mode: "inbox" | "pipeline";
  skills?: SkillSource;
  cvHash?: string;
  companies: Record<string, CompanyInfo>;
  pay: B2bSettings;
  onUpdate: (patch: JobUpdate, undoLabel?: string) => void;
  onClose?: () => void;
  /** Re-reads the board after a change made outside onUpdate (documents, history entries). */
  onReload: () => void;
}

export function JobDetail({ job, jobs, mode, skills, cvHash, companies, pay, onUpdate, onClose, onReload }: Props) {
  const [description, setDescription] = useState<{ id: string; text?: string; error?: string }>();
  const hits = useMemo(() => (skills ? matchedSkills([...job.skills, ...(job.niceSkills ?? [])], skills) : new Set<string>()), [job, skills]);
  const company = companyResearch(companies, job.company);

  useEffect(() => {
    let alive = true;
    api<{ job: Job }>(`/api/jobs/detail?id=${encodeURIComponent(job.id)}`)
      .then((r) => alive && setDescription({ id: job.id, text: r.job.description ?? r.job.summary ?? "" }))
      .catch((e) => alive && setDescription({ id: job.id, error: (e as Error).message }));
    return () => {
      alive = false;
    };
  }, [job.id]);

  const desc = description?.id === job.id ? description : undefined;
  const fit = job.fit;
  const outdated = fit?.cvHash && cvHash && fit.cvHash !== cvHash;
  const stale = staleness(job);
  const [tab, setTab] = useState<DetailTab>(mode === "pipeline" && (["applied", "interview", "offer"].includes(job.status) || (job.status === "applying" && !!job.documents?.cv)) ? "app" : "fit");
  const [now] = useState(() => Date.now());
  const followDue = !!followUpState(job, now)?.due;
  const meta = [job.workMode && WORK_MODE_LABEL[job.workMode], job.location, job.seniority && SENIORITY_LABEL[job.seniority]].filter(Boolean);

  const showSection = (section: CardSection) => {
    setTab("app");
    // After the tab has rendered.
    setTimeout(() => document.getElementById(`card-${section}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  };
  const board = mode === "pipeline";
  const negotiation = <NegotiationBox key={`${job.id}-nego`} job={job} pay={pay} onUpdate={onUpdate} />;
  const sections: Record<CardSection | "negotiation" | "channel" | "contact" | "notes", React.ReactNode> = {
    followup: board && (job.status === "applied" || job.status === "interview") && (
      <FollowUp key={`${job.id}-fu`} job={job} cvText={skills?.cv?.text} matched={job.skills.filter((s) => hits.has(s))} onChanged={onReload} />
    ),
    negotiation: !board ? null : job.status === "offer" ? (
      negotiation
    ) : (
      job.status === "interview" && (
        <details className="later-box">
          <summary>Negocjacje: gdy firma zapyta o kwotę albo złoży ofertę</summary>
          {negotiation}
        </details>
      )
    ),
    documents: <Documents key={`${job.id}-docs`} job={job} skills={skills} onChanged={onReload} />,
    steps: board && <NextStep key={job.id} job={job} onUpdate={onUpdate} />,
    channel: board && <Channels job={job} onUpdate={onUpdate} />,
    contact: board && <ContactBox job={job} onUpdate={onUpdate} />,
    history: board && <Timeline key={`${job.id}-tl`} job={job} onChanged={onReload} />,
    notes: <Notes key={`${job.id}-notes`} job={job} onUpdate={onUpdate} />,
  };
  // What the stage needs goes first; an empty section takes no room.
  const order = ([...(FIRST[job.status] ?? []), "documents", "steps", "contact", "history", "notes", "channel", "negotiation"] as (keyof typeof sections)[]).filter((x, i, all) => all.indexOf(x) === i && sections[x]);

  return (
    <article className="detail">
      <header className="detail-head">
        {onClose && (
          <button className="btn ghost back" onClick={onClose} aria-label="Zamknij">
            ←
          </button>
        )}
        <Logo src={job.logo} name={job.company} size={52} />
        <div className="detail-title">
          <h2>{job.title}</h2>
          <div className="muted">
            <b className="company-name">{job.company}</b>
            {meta.length > 0 && ` · ${meta.join(" · ")}`}
          </div>
          <div className="salary-big">{job.salaries.length ? job.salaries.map(formatSalary).join("  ·  ") : <span className="muted">Widełki nie podane</span>}</div>
          {job.salaries.some((s) => onHandRange(s, pay)) && (
            <div className="onhand">
              {job.salaries
                .map((s) => {
                  const r = onHandRange(s, pay);
                  return r && `${formatOnHand(r)} (${s.contract === "b2b" ? "B2B" : "UoP"})`;
                })
                .filter(Boolean)
                .join("  ·  ")}
              <a href="/calculator" className="small" title="Jak to policzono">
                kalkulator
              </a>
            </div>
          )}
        </div>
      </header>

      <div className="actions">
        {mode === "inbox" ? (
          <>
            <button className="btn yes" onClick={() => onUpdate({ status: "interesting" }, "Przeniesiono do Ciekawe")}>
              ✓ Ciekawe <Kbd>S</Kbd>
            </button>
            <button className="btn no" onClick={() => onUpdate({ status: "closed", closedReason: "not_for_me" }, "Odrzucono")}>
              ✗ Nie dla mnie <Kbd>X</Kbd>
            </button>
          </>
        ) : (
          <>
            <select value={job.status} onChange={(e) => onUpdate({ status: e.target.value as Status }, `Przeniesiono do ${STATUS_LABEL[e.target.value as Status]}`)} aria-label="Status">
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
            {job.status === "closed" && (
              <select value={job.closedReason ?? "not_for_me"} onChange={(e) => onUpdate({ closedReason: e.target.value as ClosedReason })} aria-label="Powód">
                {CLOSED_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {CLOSED_LABEL[r]}
                  </option>
                ))}
              </select>
            )}
            {job.status === "closed" && job.closedReason === "rejected" && (
              <select value={job.rejectReason ?? ""} onChange={(e) => onUpdate({ rejectReason: (e.target.value || null) as RejectReason | null })} aria-label="Dlaczego firma odmówiła">
                <option value="">Co powiedzieli?</option>
                {REJECT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {REJECT_LABEL[r]}
                  </option>
                ))}
              </select>
            )}
            {job.status === "offer" && (
              <label className="small muted">
                Odpowiedz do <DecideBy job={job} onUpdate={onUpdate} />
              </label>
            )}
            {job.status === "closed" && (job.closedReason ?? "not_for_me") === "not_for_me" && (
              <select value={job.dismissReason ?? ""} onChange={(e) => onUpdate({ dismissReason: (e.target.value || null) as DismissReason | null })} aria-label="Dlaczego nie dla mnie">
                <option value="">Dlaczego?</option>
                {DISMISS_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {DISMISS_LABEL[r]}
                  </option>
                ))}
              </select>
            )}
            {(job.status === "interesting" || job.status === "applying") && (
              <SentButton quiet job={job} onSent={() => onUpdate({ status: "applied", appliedAt: localDay() }, "Zapisano jako wysłane")} />
            )}
          </>
        )}
        <button className={`btn${job.starred ? " starred" : ""}`} onClick={() => onUpdate({ starred: !job.starred })} title="Wyróżnij" aria-label="Wyróżnij" aria-pressed={!!job.starred}>
          {job.starred ? "★" : "☆"}
        </button>
        {job.status === "new" && <TailorButton jobs={[job]} />}
        <span className="spacer" />
        {job.links.filter((l, i, all) => all.findIndex((x) => x.source === l.source) === i).map((l, i) => (
          <a key={l.url} className="btn" href={l.url} target="_blank" rel="noreferrer">
            {SOURCE_LABEL[l.source]} ↗{i === 0 && mode === "inbox" && <Kbd>O</Kbd>}
          </a>
        ))}
      </div>

      {["new", "interesting", "applying"].includes(job.status) && <SameCompany job={job} jobs={jobs} />}

      {stale && (
        <div className={`stale-box ${stale.level}`}>
          ⏳ <b>{stale.text}.</b>{" "}
          {stale.level === "ghost"
            ? "Takie ogłoszenia często nie są aktywnie obsadzane – zanim zainwestujesz w aplikację, zapytaj rekrutera, czy rekrutacja trwa."
            : "Warto zapytać, czy rekrutacja wciąż jest otwarta."}
        </div>
      )}

      {mode === "pipeline" && <StageLead job={job} onShow={showSection} />}

      <div className="detail-tabs" role="tablist" aria-label="Sekcje oferty">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === "company" && !company && <span className="dot" title="Firma jeszcze nie sprawdzona" />}
            {t.id === "app" && mode === "inbox" && job.documents?.cv && <span className="ready-tag">CV gotowe</span>}
            {t.id === "app" && followDue && <span className="dot warn" title="Czas na follow-up" />}
          </button>
        ))}
      </div>

      {tab === "fit" && (
        <div className="tab-body">
          <section className="box fit">
            <div className="box-head">
              <ScoreRing fit={fit} stack={techMatch(job)} size={46} />
              <div>
                <h3>{fit ? VERDICT_LABEL[fit.verdict] : "Jeszcze bez oceny"}</h3>
                <div className="muted small">{fit ? `Ocena Claude · ${ago(fit.ratedAt)}` : techMatch(job) != null ? `${techMatch(job)}% wymaganych technologii jest w Twoim CV` : "Brak listy technologii w ofercie"}</div>
              </div>
            </div>
            {fit ? (
              <>
                {outdated && <p className="warn-text">Oceniono na podstawie poprzedniego CV – poproś Claude o ponowną ocenę.</p>}
                <p>{fit.summary}</p>
                <ul className="pc">
                  {fit.strengths.map((s) => (
                    <li key={s} className="pro">
                      {s}
                    </li>
                  ))}
                  {fit.gaps.map((s) => (
                    <li key={s} className="con">
                      {s}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="muted small">
                Napisz w Claude: <i>„oceń ofertę {job.id} w Tropicielu”</i> albo <i>„oceń nowe oferty”</i>.
              </p>
            )}
          </section>
          {(job.skills.length > 0 || !!job.niceSkills?.length) && (
            <section>
              <h4>Technologie</h4>
              <div className="chips">
                {job.skills.map((s) => (
                  <span key={s} className={`chip${hits.has(s) ? " hit" : ""}`}>
                    {hits.has(s) && "✓ "}
                    {s}
                  </span>
                ))}
                {job.niceSkills?.map((s) => (
                  <span key={s} className={`chip nice${hits.has(s) ? " hit" : ""}`} title="mile widziane">
                    {s}
                  </span>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {tab === "offer" && (
        <div className="tab-body">
          <section>
            <h4>
              Opis oferty
              <span className="muted small" style={{ fontWeight: 400, marginLeft: 8, textTransform: "none", letterSpacing: 0 }}>
                opublikowana {job.publishedAt?.slice(0, 10) ?? "?"}
                {job.expiresAt && ` · wygasa ${job.expiresAt.slice(0, 10)}`}
                {job.appliedAt && ` · wysłano ${job.appliedAt}`}
              </span>
            </h4>
            {desc?.error ? <p className="warn-text">{desc.error}</p> : !desc ? <p className="muted">Pobieram opis…</p> : <div className="description">{desc.text || "(brak opisu)"}</div>}
          </section>
        </div>
      )}

      {tab === "company" && (
        <div className="tab-body">
          <CompanyBox company={company} job={job} />
        </div>
      )}

      {tab === "app" && (
        <div className="tab-body">
          {order.map((name) => (
            <div key={name} id={`card-${name}`} className="card-section">
              {sections[name]}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function CompanyBox({ company, job }: { company?: CompanyInfo; job: Job }) {
  if (!company) {
    return (
      <section className="box company empty">
        <h3>{job.company}</h3>
        <p className="muted small">
          {ACTIVE.includes(job.status)
            ? "Claude sprawdzi tę firmę (czym się zajmuje, opinie z GoWork, Glassdoor, Reddita) przy najbliższym „co nowego w Tropicielu?” – albo napisz: „sprawdź firmę " + job.company + "”."
            : "Oznacz ofertę jako Ciekawą, a Claude sprawdzi firmę i opinie pracowników."}
        </p>
      </section>
    );
  }
  return (
    <section className="box company">
      <div className="box-head">
        <div>
          <h3>{company.name}</h3>
          <div className="muted small">{[company.kind, company.industry, company.size].filter(Boolean).join(" · ")}</div>
        </div>
        {company.website && (
          <a className="small" href={company.website.startsWith("http") ? company.website : `https://${company.website}`} target="_blank" rel="noreferrer" style={{ marginLeft: "auto" }}>
            strona ↗
          </a>
        )}
      </div>
      <p>{company.summary}</p>
      {company.ratings.length > 0 && (
        <div className="ratings">
          {company.ratings.map((r) => {
            const body = (
              <>
                <b>{r.score.toLocaleString("pl-PL")}</b>
                <span className="muted">/{r.outOf}</span> {r.site}
                {r.reviews != null && <span className="muted"> · {r.reviews} opinii</span>}
              </>
            );
            return r.url ? (
              <a key={r.site} className="rating" href={r.url} target="_blank" rel="noreferrer">
                {body}
              </a>
            ) : (
              <span key={r.site} className="rating">
                {body}
              </span>
            );
          })}
        </div>
      )}
      {(company.pros.length > 0 || company.cons.length > 0) && (
        <ul className="pc">
          {company.pros.map((s) => (
            <li key={s} className="pro">
              {s}
            </li>
          ))}
          {company.cons.map((s) => (
            <li key={s} className="con">
              {s}
            </li>
          ))}
        </ul>
      )}
      {company.flags.length > 0 && (
        <ul className="pc">
          {company.flags.map((s) => (
            <li key={s} className="flag">
              {s}
            </li>
          ))}
        </ul>
      )}
      <div className="muted small sources">
        Research {ago(company.researchedAt)}
        {company.sources.map((s) => (
          <a key={s.url} href={s.url} target="_blank" rel="noreferrer">
            {s.title}
          </a>
        ))}
      </div>
    </section>
  );
}

function Channels({ job, onUpdate }: { job: Job; onUpdate: Props["onUpdate"] }) {
  return (
    <section>
      <h4>Kanał aplikacji</h4>
      <select value={job.channel ?? ""} onChange={(e) => onUpdate({ channel: (e.target.value || null) as Channel | null })} aria-label="Kanał aplikacji">
        <option value="">Nie podano</option>
        {CHANNELS.map((c) => (
          <option key={c} value={c}>
            {CHANNEL_LABEL[c]}
          </option>
        ))}
      </select>
      <p className="muted small">Rynek pokaże, który kanał daje Ci najwięcej odpowiedzi.</p>
    </section>
  );
}

function NextStep({ job, onUpdate }: { job: Job; onUpdate: Props["onUpdate"] }) {
  // Only what the user is typing lives here; otherwise the fields show the card, which Claude may change meanwhile.
  const [draft, setDraft] = useState<{ text: string; date: string; time: string }>();
  const { text, date, time } = draft ?? { text: job.nextStep?.text ?? "", date: job.nextStep?.date ?? "", time: job.nextStep?.time ?? "" };
  const edit = (change: Partial<{ text: string; date: string; time: string }>) => setDraft({ text, date, time, ...change });
  const save = () => {
    if (!draft) return;
    // A date alone is kept until its text is there.
    if (!text.trim() && !job.nextStep && (date || time)) return;
    setDraft(undefined);
    onUpdate({ nextStep: text.trim() ? { text: text.trim(), date: date || undefined, time: (date && time) || undefined } : null });
  };
  return (
    <section>
      <h4>Następny krok</h4>
      <div className="nextstep">
        <input type="text" aria-label="Następny krok" placeholder="np. Rozmowa techniczna, follow-up…" value={text} onChange={(e) => edit({ text: e.target.value })} onBlur={save} />
        <input type="date" aria-label="Data" value={date} onChange={(e) => edit({ date: e.target.value })} onBlur={save} />
        <input type="time" aria-label="Godzina" value={time} disabled={!date} onChange={(e) => edit({ time: e.target.value })} onBlur={save} />
        {job.nextStep && !draft && (
          <button className="btn small" onClick={() => onUpdate({ removeStep: job.nextStep })}>
            Zrobione
          </button>
        )}
      </div>
      <LaterSteps job={job} onUpdate={onUpdate} />
    </section>
  );
}

/** Steps planned after the next one: a task due after the interview, another round. */
function LaterSteps({ job, onUpdate }: { job: Job; onUpdate: Props["onUpdate"] }) {
  const [adding, setAdding] = useState<{ text: string; date: string; time: string }>();
  const steps = job.moreSteps ?? [];
  if (!job.nextStep) return null;
  const add = () => {
    if (!adding?.text.trim() || !adding.date) return;
    onUpdate({ addStep: { text: adding.text.trim(), date: adding.date, time: adding.time || undefined } });
    setAdding(undefined);
  };
  return (
    <>
      {steps.map((s, i) => (
        <div key={`${s.date}${s.time}${s.text}`} className="later-step small">
          <span>
            {s.date && `${s.date.slice(8, 10)}.${s.date.slice(5, 7)}${s.time ? ` ${s.time}` : ""} · `}
            {s.text}
          </span>
          {s.date && (
            <a className="btn small" href={`/api/ics?id=${job.id}&step=${i + 1}`}>
              Do kalendarza
            </a>
          )}
          <button className="btn small" onClick={() => onUpdate({ removeStep: steps.find((x) => sameStep(x, s)) })}>
            Zrobione
          </button>
        </div>
      ))}
      {adding ? (
        <div className="nextstep later-step">
          <input type="text" aria-label="Kolejny termin" placeholder="np. Zadanie domowe" value={adding.text} onChange={(e) => setAdding({ ...adding, text: e.target.value })} />
          <input type="date" aria-label="Data kolejnego terminu" value={adding.date} onChange={(e) => setAdding({ ...adding, date: e.target.value })} />
          <input type="time" aria-label="Godzina kolejnego terminu" value={adding.time} onChange={(e) => setAdding({ ...adding, time: e.target.value })} />
          <button className="btn small primary" disabled={!adding.text.trim() || !adding.date} onClick={add}>
            Dodaj
          </button>
          <button className="btn small" onClick={() => setAdding(undefined)}>
            Anuluj
          </button>
        </div>
      ) : (
        <button className="btn ghost small later-step" onClick={() => setAdding({ text: "", date: "", time: "" })}>
          + Kolejny termin
        </button>
      )}
    </>
  );
}

function Notes({ job, onUpdate }: { job: Job; onUpdate: Props["onUpdate"] }) {
  const [draft, setDraft] = useState<string>();
  const save = () => {
    if (draft === undefined) return;
    setDraft(undefined);
    if (draft !== (job.notes ?? "")) onUpdate({ notes: draft });
  };
  return (
    <section>
      <h4>Notatki</h4>
      <textarea aria-label="Notatki" rows={3} value={draft ?? job.notes ?? ""} onChange={(e) => setDraft(e.target.value)} onBlur={save} placeholder="Kontakt z rekruterem, wrażenia, pytania…" />
    </section>
  );
}
