import { localDay } from "./format";
import { allSteps } from "./steps";
import type { Job } from "./types";

/** Days without an answer after which a reminder is due (again). */
export const FOLLOW_UP_DAYS = 7;
/** Days of silence after an interview before asking about the decision. */
export const AFTER_INTERVIEW_DAYS = 5;
/** After this many reminders without an answer, suggest letting the application go. */
export const MAX_FOLLOW_UPS = 2;

export interface FollowUpState {
  /** Waiting for an answer to the application, or for the decision after an interview. */
  stage: "applied" | "interview";
  /** Reminders already sent. */
  count: number;
  /** Days since the last contact (sending, a reminder, an e-mail, the interview); own notes do not count. */
  quietDays: number;
  /** A reminder is due now. */
  due: boolean;
  /** Reminders were sent and still nothing: time to close it. */
  giveUp: boolean;
}

const CONTACT_KINDS = new Set(["sent", "follow_up", "reply", "interview_invite", "task", "rejection", "offer"]);
const COMPANY_KINDS = new Set(["reply", "interview_invite", "task"]);

/** Whether the user should send a reminder about an application still waiting for an answer. */
export function followUpState(job: Pick<Job, "status" | "statusChangedAt" | "appliedAt" | "events" | "nextStep" | "moreSteps">, now = Date.now()): FollowUpState | undefined {
  if (job.status !== "applied" && job.status !== "interview") return undefined;
  const contacts = (job.events ?? []).filter((e) => CONTACT_KINDS.has(e.kind));
  const today = localDay(new Date(now));
  // A step whose day has passed (the interview took place) no longer holds the reminder back.
  const steps = allSteps(job);
  const past = steps.findLast((s) => s.date && s.date < today)?.date;
  // Without a date a step ("czekam na odpowiedź") holds back only the question about an interview not yet arranged.
  const planned = steps.some((s) => (s.date ? s.date >= today : job.status === "interview" && !past));
  const times = [job.statusChangedAt, job.appliedAt && `${job.appliedAt}T00:00:00Z`, past && `${past}T00:00:00Z`, ...contacts.map((e) => e.at)]
    .filter((t): t is string => !!t)
    .map((t) => Date.parse(t))
    .filter((t) => !Number.isNaN(t));
  const last = Math.max(...times);
  const quietDays = Math.floor((now - last) / 86_400_000);
  // Reminders since the company last wrote: after a reply or an interview the count starts again.
  const lastAnswer = Math.max(0, past ? Date.parse(`${past}T00:00:00Z`) : 0, ...contacts.filter((e) => COMPANY_KINDS.has(e.kind)).map((e) => Date.parse(e.at)));
  const count = contacts.filter((e) => e.kind === "follow_up" && Date.parse(e.at) >= lastAnswer).length;
  const quiet = quietDays >= (job.status === "interview" ? AFTER_INTERVIEW_DAYS : FOLLOW_UP_DAYS) && !planned;
  return { stage: job.status, count, quietDays, due: quiet && count < MAX_FOLLOW_UPS, giveUp: quiet && count >= MAX_FOLLOW_UPS };
}

const EN_WORDS = /\b(the|and|you|with|will|our|we|are|for|experience|team|skills)\b/gi;
const PL_WORDS = /\b(i|w|z|na|się|oraz|dla|jest|będziesz|doświadczenie|zespół|umiejętności|oferujemy|wymagania)\b/gi;

/** The offer's language: from the tailored documents, else a word count on the description. */
export function offerLanguage(job: Pick<Job, "documents" | "description" | "summary" | "title">): "pl" | "en" {
  const fromDocs = job.documents?.letter?.language ?? job.documents?.cv?.language;
  if (fromDocs) return fromDocs;
  const text = `${job.title} ${job.description ?? job.summary ?? ""}`;
  const en = text.match(EN_WORDS)?.length ?? 0;
  const pl = text.match(PL_WORDS)?.length ?? 0;
  if (/[ąćęłńóśźż]/i.test(text) && pl >= en) return "pl";
  return en > pl ? "en" : "pl";
}

/** The user's name: the heading of a tailored CV, else a short first line of the CV that looks like a name. */
export function applicantName(job: Pick<Job, "documents">, cvText?: string): string | undefined {
  const heading = job.documents?.cv?.markdown.match(/^#\s+(.+)$/m)?.[1]?.trim();
  if (heading) return heading.replace(/\*+/g, "");
  const first = cvText?.split("\n").map((l) => l.trim()).find(Boolean);
  if (first && /^[\p{Lu}][\p{L}'-]+(\s+[\p{Lu}][\p{L}'-]+){1,3}$/u.test(first)) return first;
  return undefined;
}

const plDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

export interface FollowUpDraft {
  subject: string;
  body: string;
  language: "pl" | "en";
}

/**
 * A short, polite reminder about an application. Neutral in grammatical gender (Polish), concrete
 * (role, date, the skills that match), no pressure. The user edits it before sending.
 */
export function followUpDraft(
  job: Pick<Job, "title" | "company" | "appliedAt" | "statusChangedAt" | "events" | "documents" | "description" | "summary"> & { status?: Job["status"] },
  opts: { name?: string; matched?: string[] } = {},
): FollowUpDraft {
  const language = offerLanguage(job);
  const second = (job.events ?? []).some((e) => e.kind === "follow_up");
  const sentOn = job.appliedAt ?? job.statusChangedAt.slice(0, 10);
  const skills = (opts.matched ?? []).slice(0, 2);
  if (job.status === "interview") {
    return language === "en"
      ? {
          language,
          subject: `Interview for ${job.title}: next steps`,
          body: ["Hello,", "", `Thank you again for the conversation about the ${job.title} position at ${job.company}. I remain very interested. Could you let me know what the next steps are and when I can expect a decision?`, "", "If you need anything else from me, I will be glad to send it.", "", "Best regards,", opts.name ?? "[Your name]"].join("\n"),
        }
      : {
          language,
          subject: `Rozmowa na stanowisko ${job.title}: kolejne kroki`,
          body: ["Dzień dobry,", "", `jeszcze raz dziękuję za rozmowę o stanowisku ${job.title} w firmie ${job.company}. Rola nadal bardzo mnie interesuje. Czy mogę prosić o informację, jakie są kolejne kroki i kiedy można spodziewać się decyzji?`, "", "Jeśli potrzebują Państwo ode mnie czegoś jeszcze, chętnie to prześlę.", "", "Pozdrawiam serdecznie,", opts.name ?? "[Imię i nazwisko]"].join("\n"),
        };
  }
  if (language === "en") {
    const fit = skills.length ? ` My experience with ${skills.join(" and ")} matches what you are looking for, and I would be glad to tell you more about it.` : "";
    const lines = second
      ? [
          "Hello,",
          "",
          `I am following up once more on my application for the ${job.title} position (sent on ${sentOn}). The role is still of great interest to me. Could you let me know whether the recruitment is still open and what the next steps are?`,
          "",
          "Thank you for your time.",
        ]
      : [
          "Hello,",
          "",
          `On ${sentOn} I applied for the ${job.title} position at ${job.company}. I would like to ask about the status of the recruitment and whether there is anything else you need from me.${fit}`,
          "",
          "Thank you in advance for your reply.",
        ];
    return {
      language,
      subject: `${second ? "Follow-up: " : ""}Application for ${job.title}: status`,
      body: [...lines, "", "Best regards,", opts.name ?? "[Your name]"].join("\n"),
    };
  }
  const fit = skills.length ? ` Moje doświadczenie (${skills.join(", ")}) dobrze odpowiada Państwa wymaganiom, chętnie opowiem o nim więcej.` : "";
  const lines = second
    ? [
        "Dzień dobry,",
        "",
        `uprzejmie przypominam się w sprawie aplikacji na stanowisko ${job.title} (wysłanej ${plDate(sentOn)}). To stanowisko nadal bardzo mnie interesuje. Czy mogę prosić o informację, czy rekrutacja jest wciąż otwarta i jakie są kolejne kroki?`,
        "",
        "Dziękuję za poświęcony czas.",
      ]
    : [
        "Dzień dobry,",
        "",
        `piszę w sprawie mojej aplikacji na stanowisko ${job.title} w firmie ${job.company}, przesłanej ${plDate(sentOn)}. Czy mogę prosić o informację, na jakim etapie jest rekrutacja i czy potrzebują Państwo ode mnie dodatkowych informacji?${fit}`,
        "",
        "Z góry dziękuję za odpowiedź.",
      ];
  return {
    language,
    subject: `${second ? "Ponownie: " : ""}Aplikacja na stanowisko ${job.title}: pytanie o status`,
    body: [...lines, "", "Pozdrawiam serdecznie,", opts.name ?? "[Imię i nazwisko]"].join("\n"),
  };
}
