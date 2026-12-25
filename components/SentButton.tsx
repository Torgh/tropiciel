"use client";

import { useState } from "react";
import { blanksIn } from "@/lib/cvCheck";
import type { Job } from "@/lib/types";

/** "Wysłane", which asks once more when the documents still have a "[do uzupełnienia]". */
export function SentButton({ job, onSent }: { job: Pick<Job, "documents">; onSent: () => void }) {
  const [asked, setAsked] = useState(false);
  const blanks = blanksIn(job);
  if (!blanks || !asked) {
    return (
      <button className="btn yes" onClick={() => (blanks ? setAsked(true) : onSent())}>
        Wysłane
      </button>
    );
  }
  return (
    <span className="actions-row" role="alert">
      <span className="error small">Puste pola w dokumentach: {blanks}</span>
      <button className="btn small yes" onClick={onSent}>
        Wysłane mimo to
      </button>
      <button className="btn small" onClick={() => setAsked(false)}>
        Jeszcze nie
      </button>
    </span>
  );
}
