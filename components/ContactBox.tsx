"use client";

import { useState } from "react";
import type { Contact, Job } from "@/lib/types";
import type { JobUpdate } from "./api";

const CONTACT_FIELDS: { key: keyof Contact; label: string; type: string }[] = [
  { key: "name", label: "Imię i nazwisko", type: "text" },
  { key: "role", label: "Rola", type: "text" },
  { key: "email", label: "E-mail", type: "email" },
  { key: "phone", label: "Telefon", type: "tel" },
  { key: "linkedin", label: "Profil LinkedIn", type: "url" },
];

/** Who to write to about an application; saved when a field is left. */
export function ContactBox({ job, onUpdate, title = "Kontakt" }: { job: Job; onUpdate: (patch: JobUpdate) => void; title?: string }) {
  const [draft, setDraft] = useState<Contact>();
  const c = draft ?? job.contact ?? {};
  const save = () => {
    if (!draft) return;
    setDraft(undefined);
    onUpdate({ contact: Object.fromEntries(CONTACT_FIELDS.map(({ key }) => [key, draft[key] ?? ""])) as Contact });
  };
  return (
    <section>
      <h4>{title}</h4>
      <div className="contact">
        {CONTACT_FIELDS.map(({ key, label, type }) => (
          <input key={key} type={type} placeholder={label} aria-label={label} value={c[key] ?? ""} onChange={(e) => setDraft({ ...c, [key]: e.target.value })} onBlur={save} />
        ))}
      </div>
      {!draft && job.contact && (
        <div className="actions-row small">
          {job.contact.email && <a href={`mailto:${encodeURIComponent(job.contact.email)}`}>Napisz</a>}
          {job.contact.phone && <a href={`tel:${job.contact.phone.replace(/[^+\d]/g, "")}`}>Zadzwoń</a>}
          {/^https:\/\//i.test(job.contact.linkedin ?? "") && (
            <a href={job.contact.linkedin} target="_blank" rel="noreferrer">
              LinkedIn
            </a>
          )}
        </div>
      )}
    </section>
  );
}
