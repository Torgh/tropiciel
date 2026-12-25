import { followUpState, FOLLOW_UP_DAYS } from "./followup";
import { localDay, plural } from "./format";
import { dueLabel } from "./plan";
import { allSteps, isTask } from "./steps";
import type { Job } from "./types";

/** The one thing to do on a card now. `action` names the button, `wait` has none. */
export interface StageLead {
  action: "tailor" | "send" | "followUp" | "debrief" | "prep" | "step" | "offers" | "plan" | "wait";
  title: string;
  sub?: string;
  urgent?: boolean;
}

const days = (n: number) => `${n} ${plural(n, "dzień", "dni", "dni")}`;

/** What the top of an offer's card says at its stage; nothing for new and closed offers. */
export function stageLead(job: Job, now = Date.now()): StageLead | undefined {
  const today = localDay(new Date(now));
  if (job.status === "interesting" || job.status === "applying") {
    return job.documents?.cv
      ? { action: "send", title: "Sprawdź CV i wyślij aplikację", sub: "CV do tej oferty jest gotowe" }
      : { action: "tailor", title: "Dopasuj CV do tej oferty", sub: "Potem sprawdzisz je i wyślesz krok po kroku" };
  }
  if (job.status === "offer") {
    const by = job.decideBy;
    return { action: "offers", title: by ? `Odpowiedz na ofertę: ${dueLabel(by, today)}` : "Ustal, do kiedy masz odpowiedzieć na ofertę", sub: "Przed odpowiedzią porównaj warunki i sprawdź negocjacje poniżej", urgent: !!by && by <= today };
  }
  if (job.status !== "applied" && job.status !== "interview") return undefined;

  const steps = allSteps(job);
  const fu = followUpState(job, now);
  if (job.status === "interview") {
    const past = steps.find((s) => s.date && s.date < today && !isTask(s));
    if (past && !fu?.due) return { action: "debrief", title: "Zapisz, jak poszła rozmowa", sub: `${past.text} · ${dueLabel(past.date!, today).replace(" po terminie", " temu")}`, urgent: true };
  }
  const next = steps[0];
  if (next && !fu?.due) {
    const late = !!next.date && next.date < today;
    const when = next.date && [dueLabel(next.date, today), next.time].filter(Boolean).join(", ");
    return { action: job.status === "interview" && !isTask(next) ? "prep" : "step", title: `Następny krok: ${next.text}`, sub: when || undefined, urgent: late };
  }
  if (fu?.giveUp) return { action: "wait", title: `Cisza od ${fu.quietDays} dni mimo przypomnień`, sub: "Rozważ zamknięcie i skup się na innych ofertach" };
  if (fu?.due) return { action: "followUp", title: job.status === "interview" ? "Zapytaj o decyzję po rozmowie" : "Przypomnij się firmie", sub: `Cisza od ${fu.quietDays} dni`, urgent: true };
  if (job.status === "interview") return { action: "plan", title: "Wpisz termin rozmowy albo następny krok" };
  return { action: "wait", title: "Czekasz na odpowiedź", sub: `Przypomnienie za ${days(Math.max(1, FOLLOW_UP_DAYS - (fu?.quietDays ?? 0)))}` };
}
