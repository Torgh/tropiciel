"use client";

import { useState } from "react";
import type { Job } from "@/lib/types";
import type { JobUpdate } from "./api";

/** The day by which the company expects an answer. Only a draft lives here while typing: Claude may change the card. */
export function DecideBy({ job, onUpdate }: { job: Pick<Job, "decideBy">; onUpdate: (patch: JobUpdate) => void }) {
  const [draft, setDraft] = useState<string>();
  const save = () => {
    if (draft !== undefined && draft !== (job.decideBy ?? "")) onUpdate({ decideBy: draft || null });
    setDraft(undefined);
  };
  return <input type="date" aria-label="Odpowiedz na ofertę do" value={draft ?? job.decideBy ?? ""} onChange={(e) => setDraft(e.target.value)} onBlur={save} />;
}
