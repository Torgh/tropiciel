"use client";

import Link from "next/link";
import { useState } from "react";
import { stageLead, type StageLead as Lead } from "@/lib/stage";
import type { Job } from "@/lib/types";
import { TailorButton } from "./Tailor";
import { CopyPrompt, Icon, type IconName } from "./ui";

export type CardSection = "documents" | "followup" | "history" | "steps";

const ICON: Record<Lead["action"], IconName> = { tailor: "sparkle", send: "send", followUp: "mail", debrief: "calendar", prep: "target", step: "calendar", offers: "calendar", plan: "calendar", wait: "clock" };

/** The top of the card: what to do now, with one main button. */
export function StageLead({ job, onShow }: { job: Job; onShow: (section: CardSection) => void }) {
  const [now] = useState(() => Date.now());
  const lead = stageLead(job, now);
  if (!lead) return null;
  const show = (section: CardSection, label: string) => (
    <button className="btn primary" onClick={() => onShow(section)}>
      {label}
    </button>
  );
  const dated = !lead.urgent && (lead.action === "prep" || lead.action === "step") && job.nextStep?.date;
  return (
    <section className={`stage-lead${lead.urgent ? " urgent" : ""}`} aria-label="Co teraz">
      <Icon name={ICON[lead.action]} size={20} />
      <div className="stage-lead-text">
        <b>{lead.title}</b>
        {lead.sub && <span className="small">{lead.sub}</span>}
      </div>
      <span className="actions-row">
        {lead.action === "tailor" && (
          <>
            <TailorButton jobs={[job]} />
            <Link className="btn small" href={`/send?id=${job.id}`}>
              Wyślij bez tego
            </Link>
          </>
        )}
        {lead.action === "send" && (
          <Link className="btn primary" href={`/send?id=${job.id}`}>
            Wyślij
          </Link>
        )}
        {lead.action === "followUp" && show("followup", "Przygotuj wiadomość")}
        {lead.action === "debrief" && show("history", "Zapisz przebieg")}
        {lead.action === "step" && lead.urgent && show("steps", "Odhacz albo zmień termin")}
        {lead.action === "plan" && show("steps", "Wpisz termin")}
        {lead.action === "prep" && (job.documents?.prep ? show("documents", "Przygotowanie") : <CopyPrompt label="Kopiuj prośbę o przygotowanie" text={`Przygotuj mnie do rozmowy ${job.id} w Tropicielu`} />)}
        {lead.action === "offers" && (
          <Link className="btn primary" href="/offers">
            Porównaj oferty
          </Link>
        )}
        {dated && (
          <a className="btn small" href={`/api/ics?id=${job.id}`}>
            Do kalendarza
          </a>
        )}
      </span>
    </section>
  );
}
