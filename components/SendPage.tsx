"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { localDay } from "@/lib/format";
import { sendQueue } from "@/lib/jobs";
import { markdownToText } from "@/lib/markdown";
import { answersOf, blankLines, isReferralStep, peopleSearch, REFERRAL_DAYS, referralDraft, referralStep, withAnswer, withLine } from "@/lib/send";
import { CHANNEL_LABEL, CHANNELS, DOC_LABEL, type Channel, type DocKind, type Job } from "@/lib/types";
import { api, useBoard, type JobUpdate } from "./api";
import { ContactBox } from "./ContactBox";
import { CvCheckBox } from "./CvCheckBox";
import { TopNav } from "./Nav";
import { SameCompany } from "./SameCompany";
import { SentButton } from "./SentButton";
import { ReviseCv, TailorButton, TailorProvider } from "./Tailor";
import { CopyPrompt, Icon } from "./ui";

/** One application on one screen: check, ask someone there, attach, paste, send, next. The user does the sending. */
export function SendPage({ id }: { id?: string }) {
  const router = useRouter();
  const { data, error, load, update } = useBoard();
  if (!data) return <div className="app"><TopNav active="today" /><div className="page">{error ? <p className="error">{error}</p> : <p className="muted">Wczytuję…</p>}</div></div>;

  const queue = sendQueue(data.jobs, Date.parse(data.now));
  const job = data.jobs.find((j) => j.id === (id ?? queue[0]?.jobId));
  const rest = queue.filter((q) => q.jobId !== job?.id);
  const next = rest[0] && data.jobs.find((j) => j.id === rest[0].jobId);
  const sent = !!job && ["applied", "interview", "offer"].includes(job.status);

  return (
    <TailorProvider onDone={load}>
      <div className="app">
        <TopNav active="today" />
        <div className="page send-page">
          {error && <p className="error">{error}</p>}
          {!job ? (
            <section className="panel">
              <h1>Nic nie czeka na wysłanie</h1>
              <p>Oznacz w Skrzynce oferty jako ciekawe, a trafią do kolejki.</p>
              <Link className="btn primary" href="/">Wróć do Dziś</Link>
            </section>
          ) : (
            <>
              <header className="send-head">
                <div>
                  <h1>{job.title}</h1>
                  <p className="muted">
                    {job.company} · <Link href={`/?job=${job.id}`}>szczegóły oferty</Link>
                  </p>
                </div>
                {next && !sent && (
                  <Link className="btn" href={`/send?id=${next.id}`}>
                    Pomiń, następna ({rest.length})
                  </Link>
                )}
              </header>
              {!sent && <SameCompany job={job} jobs={data.jobs} />}
              {sent ? (
                <section className="panel">
                  <h2>Wysłane</h2>
                  <p>Tropiciel przypomni o sobie, jeśli firma nie odpowie.</p>
                  <div className="actions-row">
                    {next ? (
                      <button className="btn primary" onClick={() => router.push(`/send?id=${next.id}`)}>
                        Następna: {next.title}, {next.company}
                      </button>
                    ) : (
                      <Link className="btn primary" href="/">To była ostatnia, wróć do Dziś</Link>
                    )}
                  </div>
                </section>
              ) : (
                <Steps
                  key={job.id}
                  job={job}
                  cvText={data.profile.cvText}
                  cvHash={data.profile.cvHash}
                  skills={data.profile.skills}
                  onReload={load}
                  onUpdate={(patch) => update([job.id], patch)}
                  onSent={(channel) => {
                    update([job.id], { status: "applied", appliedAt: localDay(), channel, ...(isReferralStep(job) && { nextStep: null }) });
                  }}
                />
              )}
            </>
          )}
        </div>
      </div>
    </TailorProvider>
  );
}

function Steps({ job, cvText, cvHash, skills, onReload, onUpdate, onSent }: { job: Job; cvText?: string; cvHash?: string; skills: string[]; onReload: () => Promise<void>; onUpdate: (patch: JobUpdate) => void; onSent: (channel: Channel) => void }) {
  const [channel, setChannel] = useState<Channel>(job.channel ?? "portal");
  const docs = job.documents ?? {};
  const answers = docs.answers ? answersOf(docs.answers.markdown) : [];
  const openAnswers = answers.filter((a) => a.blank).length;
  const [current, setCurrent] = useState(0);
  const step = referralStep(job);
  const query = `id=${job.id}&doc=`;
  const blanks = (["cv", "letter", "message"] as const).flatMap((kind) => (docs[kind] ? blankLines(docs[kind].markdown).map((blank) => ({ kind, blank })) : []));
  const saveDoc = async (doc: DocKind, markdown: string | undefined) => {
    if (markdown == null) {
      await onReload();
      throw new Error("Dokument zmienił się w międzyczasie. Sprawdź go i spróbuj jeszcze raz.");
    }
    await api("/api/docs", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: job.id, doc, markdown }) });
    await onReload();
  };
  return (
    <>
      <Step n={0} title="Sprawdź CV" note={blanks.length ? `puste pola: ${blanks.length}` : undefined} current={current} onOpen={setCurrent} next={docs.cv ? "CV sprawdzone, dalej" : "Wyślę ogólne CV, dalej"} quiet={!docs.cv}>
        {docs.cv ? <CvCheckBox job={job} cvText={cvText} cvHash={cvHash} skills={skills} /> : <p>Nie ma jeszcze CV dopasowanego do tej oferty.</p>}
        <ReviseCv job={job} cvText={cvText} cvHash={cvHash} skills={skills} />
        {blanks.map(({ kind, blank }) => (
          <Fill key={kind + blank.from + blank.line} label={DOC_LABEL[kind]} text={blank.line} blank onSave={(text) => saveDoc(kind, withLine(docs[kind]!.markdown, blank, text))} />
        ))}
        <div className="actions-row">
          <TailorButton jobs={[job]} />
          {docs.cv && <Link className="btn small" href={`/?job=${job.id}`}>Podgląd i edycja dokumentów</Link>}
        </div>
      </Step>

      <Step n={1} title="Kogo tam znasz?" current={current} onOpen={setCurrent} next="Dalej do formularza">
        <p>Zanim wyślesz formularz, sprawdź, czy ktoś z {job.company} może Cię polecić. Jeśli nie, napisz do osoby, która prowadzi rekrutację.</p>
        <div className="actions-row">
          <a className="btn small" href={peopleSearch(job.company)} target="_blank" rel="noreferrer">Szukaj osób na LinkedIn</a>
          <CopyPrompt label="Kopiuj prośbę o polecenie" text={referralDraft(job)} />
          {docs.message && <CopyPrompt label="Kopiuj wiadomość do rekrutera" text={markdownToText(docs.message.markdown)} />}
          {step && (
            <button className="btn small" onClick={() => { onUpdate({ nextStep: step }); setChannel("referral"); }}>
              Zapytałem(-am), przypomnij za {REFERRAL_DAYS} dni
            </button>
          )}
        </div>
        <ContactBox job={job} onUpdate={onUpdate} title="Osoba do kontaktu" />
        <p className="muted small">Wystarczy e-mail albo profil LinkedIn: tam trafi przypomnienie, jeśli firma będzie milczeć.</p>
        {job.nextStep && <p className="muted small">Zaplanowane: {job.nextStep.text}{job.nextStep.date && `, ${job.nextStep.date}`}</p>}
      </Step>

      <Step n={2} title="Wypełnij formularz" note={openAnswers ? `puste odpowiedzi: ${openAnswers}` : undefined} current={current} onOpen={setCurrent} next="Formularz wysłany, dalej">
        <div className="actions-row">
          <a className="btn primary" href={job.url} target="_blank" rel="noreferrer">Otwórz ogłoszenie</a>
          {docs.cv && <a className="btn" href={`/print?${query}cv`} target="_blank" rel="noreferrer">CV: PDF</a>}
          {docs.cv && <a className="btn" href={`/api/docs?${query}cv&format=docx`}>CV: DOCX</a>}
          {docs.letter && <a className="btn" href={`/print?${query}letter`} target="_blank" rel="noreferrer">List: PDF</a>}
          {docs.letter && <CopyPrompt label="Kopiuj list" text={markdownToText(docs.letter.markdown)} />}
        </div>
        {answers.map((a) => (
          <Fill key={a.from + a.source} label={a.question} text={a.source} shown={a.text} blank={a.blank} copy onSave={(text) => saveDoc("answers", withAnswer(docs.answers!.markdown, a, text))} />
        ))}
      </Step>

      <section className="send-bar" aria-label="Zapisz wysłanie">
        <div className="send-progress">
          <span className="small" role="status">
            Krok {current + 1} z {STEPS}{current === STEPS - 1 && ": zapisz wysłanie"}
          </span>
          <span className="flow-track wide">
            <span style={{ width: `${((current + 1) / STEPS) * 100}%` }} />
          </span>
        </div>
        <div className="actions-row">
          <label className="send-channel">
            Jak wysłane{" "}
            <select value={channel} onChange={(e) => setChannel(e.target.value as Channel)}>
              {CHANNELS.map((c) => (
                <option key={c} value={c}>{CHANNEL_LABEL[c]}</option>
              ))}
            </select>
          </label>
          <SentButton job={job} onSent={() => onSent(channel)} />
        </div>
      </section>
    </>
  );
}

const STEPS = 4;

/** One step of the sending: only the current one is open. A closed one stays mounted, so typed text is not lost. */
function Step({ n, title, note, current, onOpen, next, quiet, children }: { n: number; title: string; note?: string; current: number; onOpen: (n: number) => void; next: string; quiet?: boolean; children: React.ReactNode }) {
  const open = n === current;
  const done = n < current;
  return (
    <section className={`panel send-step${open ? " open" : ""}`}>
      <h2>
        <button aria-expanded={open} onClick={() => onOpen(n)}>
          <span className={`step-dot${done && !note ? " done" : ""}`}>{done && !note ? <Icon name="check" size={14} /> : n + 1}</span>
          {title}
          {note && <span className="warn-text small">{note}</span>}
        </button>
      </h2>
      <div hidden={!open}>
        {children}
        <button className={`btn${quiet ? "" : " primary"} step-next`} onClick={() => onOpen(n + 1)}>
          {next}
        </button>
      </div>
    </section>
  );
}

/** A piece of a document: a blank one opens for typing at once, the others with "Zmień". */
function Fill({ label, text, shown = text, blank, copy, onSave }: { label?: string; text: string; shown?: string; blank: boolean; copy?: boolean; onSave: (text: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | undefined>(blank ? text : undefined);
  const [state, setState] = useState<{ busy?: boolean; error?: string }>({});
  const save = async () => {
    setState({ busy: true });
    try {
      await onSave(draft!);
      setDraft(undefined);
      setState({});
    } catch (e) {
      setState({ error: (e as Error).message });
    }
  };
  return (
    <div className="send-answer">
      <div className="send-text">
        {label && <b>{label}</b>}
        {draft === undefined ? <p>{shown}</p> : <textarea aria-label={label ?? "Odpowiedź"} rows={Math.min(8, draft.split("\n").length + 1)} value={draft} onChange={(e) => setDraft(e.target.value)} />}
        {blank && <span className="error small">Uzupełnij przed wysłaniem</span>}
        {state.error && <p className="error small">{state.error}</p>}
      </div>
      {draft === undefined ? (
        <span className="actions-row">
          <button className="btn small" onClick={() => setDraft(text)}>Zmień</button>
          {copy && <CopyPrompt label="Kopiuj" text={shown} />}
        </span>
      ) : (
        <span className="actions-row">
          {!blank && <button className="btn small" onClick={() => (setDraft(undefined), setState({}))}>Anuluj</button>}
          <button className="btn small primary" disabled={state.busy || !draft.trim() || draft === text} onClick={save}>Zapisz</button>
        </span>
      )}
    </div>
  );
}
