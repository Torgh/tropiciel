"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { changedLines, checkCv, isOutdated, MAX_PAGES, REFRESH_CV } from "@/lib/cvCheck";
import type { TailorState } from "@/lib/server/tailor";
import type { Job } from "@/lib/types";
import { api } from "./api";

interface Tailoring {
  states: Record<string, TailorState>;
  start: (ids: string[]) => Promise<void>;
  /** Asks for a change of the CV of one offer, or for the version before the last change. */
  revise: (id: string, what: { instruction: string } | { restore: true }) => Promise<void>;
  error?: string;
}

const Context = createContext<Tailoring>({ states: {}, start: async () => {}, revise: async () => {} });
const POLL_MS = 3000;
const active = (s?: TailorState) => s?.state === "waiting" || s?.state === "running";

/** Follows the packages Claude prepares in the background; `onDone` re-reads the board when one is ready. */
export function TailorProvider({ onDone, children }: { onDone: () => void; children: React.ReactNode }) {
  const [states, setStates] = useState<Tailoring["states"]>({});
  const [error, setError] = useState<string>();
  const before = useRef<Tailoring["states"]>({});
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const take = useCallback((next: Tailoring["states"]) => {
    const finished = Object.entries(next).some(([id, s]) => !active(s) && active(before.current[id]));
    before.current = next;
    setStates(next);
    if (finished) done.current();
  }, []);

  const load = useCallback(() => api<{ states: Tailoring["states"] }>("/api/tailor").then((r) => take(r.states), () => undefined), [take]);
  const busy = Object.values(states).some(active);
  useEffect(() => {
    const first = setTimeout(load, 0);
    const t = busy ? setInterval(load, POLL_MS) : undefined;
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load, busy]);

  const start = useCallback(
    async (ids: string[]) => {
      setError(undefined);
      try {
        take((await api<{ states: Tailoring["states"] }>("/api/tailor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) })).states);
      } catch (e) {
        setError((e as Error).message);
      }
    },
    [take],
  );

  const revise = useCallback(
    async (id: string, what: { instruction: string } | { restore: true }) => {
      take((await api<{ states: Tailoring["states"] }>("/api/tailor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, ...what }) })).states);
      if ("restore" in what) done.current();
    },
    [take],
  );

  return <Context.Provider value={{ states, start, revise, error }}>{children}</Context.Provider>;
}

/** "Dopasuj CV" for the offers that have none yet; shows how the work goes. Nothing is sent to the company. */
export function TailorButton({ jobs, label = "Dopasuj CV" }: { jobs: Job[]; label?: string }) {
  const { states, start, error } = useContext(Context);
  const todo = jobs.filter((j) => !j.documents?.cv);
  if (!todo.length) return null;
  const idle = todo.filter((j) => !active(states[j.id]));
  const running = todo.some((j) => states[j.id]?.state === "running");
  const failed = idle.map((j) => states[j.id]?.error).find(Boolean) ?? error;
  return (
    <span className="tailor">
      {idle.length ? (
        <button className="btn primary small" onClick={() => start(idle.map((j) => j.id))} title="Claude przygotuje CV, list, odpowiedzi i wiadomość. Zużywa limit Twojego Claude Code i niczego nie wysyła do firmy.">
          {failed ? "Spróbuj ponownie" : label}
        </button>
      ) : (
        <span className="tailor-busy" role="status">
          {running ? "Claude przygotowuje pakiet, zwykle minutę lub dwie…" : "W kolejce do przygotowania"}
        </span>
      )}
      {failed && idle.length > 0 && <span className="error small">{failed}</span>}
    </span>
  );
}

/** "Popraw CV": a request in the user's words or one of the ready ones, then what has changed and the way back. */
export function ReviseCv({ job, cvText, cvHash, skills }: { job: Job; cvText?: string; cvHash?: string; skills: string[] }) {
  const { states, revise } = useContext(Context);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const cv = job.documents?.cv;
  if (!cv) return null;
  const state = states[job.id];
  const busy = active(state);
  const check = checkCv(job, { cvText, skills });
  const ready = [
    isOutdated(cv, cvHash) && { label: "Odśwież z aktualnego CV", ask: REFRESH_CV },
    check && check.pages > MAX_PAGES && { label: `Skróć do ${MAX_PAGES} stron`, ask: `Skróć CV do ${MAX_PAGES} stron: skróć to, co najmniej ważne dla tej oferty.` },
    !!check?.keywords.addable.length && { label: "Dodaj brakujące słowa", ask: `Dodaj, jeśli potwierdza to moje CV: ${check.keywords.addable.join(", ")}. Pisz nazwy poprawnie.` },
  ].filter((x): x is { label: string; ask: string } => !!x);
  const send = async (what: { instruction: string } | { restore: true }) => {
    setError(undefined);
    try {
      await revise(job.id, what);
      setText("");
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const diff = job.previousCv && changedLines(job.previousCv.markdown, cv.markdown);
  const failed = error ?? (state?.instruction ? state.error : undefined);
  return (
    <div className="revise">
      {busy ? (
        <span className="tailor-busy" role="status">
          {state.state === "running" ? "Claude poprawia CV, zwykle minutę lub dwie…" : "W kolejce do poprawienia"}
        </span>
      ) : (
        <>
          {ready.length > 0 && (
            <div className="actions-row">
              {ready.map((r) => (
                <button key={r.label} className="btn small" onClick={() => send({ instruction: r.ask })}>
                  {r.label}
                </button>
              ))}
            </div>
          )}
          <form
            className="revise-ask"
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) void send({ instruction: text });
            }}
          >
            <input type="text" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} aria-label="Co poprawić w CV" placeholder="Co poprawić? np. mocniej pokaż zarządzanie zespołem" />
            <button className="btn primary small" disabled={!text.trim()} title="Zużywa limit Twojego Claude Code. Obecna wersja zostanie zachowana.">
              Popraw CV
            </button>
          </form>
        </>
      )}
      {failed && !busy && <p className="error small">{failed}</p>}
      {diff && !busy && diff.added.length + diff.removed.length > 0 && (
        <details className="revise-diff">
          <summary>
            Ostatnia zmiana: wiersze dodane {diff.added.length}, usunięte {diff.removed.length}
          </summary>
          <ul>
            {diff.removed.map((l, i) => (
              <li key={`r${i}`} className="removed">
                {l}
              </li>
            ))}
            {diff.added.map((l, i) => (
              <li key={`a${i}`} className="added">
                {l}
              </li>
            ))}
          </ul>
          <button className="btn small" onClick={() => send({ restore: true })}>
            Przywróć poprzednią wersję
          </button>
        </details>
      )}
    </div>
  );
}
