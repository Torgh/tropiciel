"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { TailorState } from "@/lib/server/tailor";
import type { Job } from "@/lib/types";
import { api } from "./api";

interface Tailoring {
  states: Record<string, TailorState>;
  start: (ids: string[]) => Promise<void>;
  error?: string;
}

const Context = createContext<Tailoring>({ states: {}, start: async () => {} });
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

  return <Context.Provider value={{ states, start, error }}>{children}</Context.Provider>;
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
