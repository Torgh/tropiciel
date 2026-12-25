import { BLANK } from "./cvCheck";
import { localDay } from "./format";
import { markdownToText } from "./markdown";
import type { Job } from "./types";

/** Helpers of the "Wyślij" page: everything one application needs, ready to paste. */

export interface Answer {
  question?: string;
  text: string;
  /** Still has a "[do uzupełnienia]". */
  blank: boolean;
}

/** The form answers one by one: the document has a heading per question. */
export function answersOf(md: string): Answer[] {
  const out: { question?: string; lines: string[] }[] = [{ lines: [] }];
  for (const line of md.replace(/\r\n/g, "\n").split("\n")) {
    const heading = line.match(/^#{2,4}\s+(.+)/);
    if (heading) out.push({ question: markdownToText(heading[1]).trim(), lines: [] });
    // The title of the document is not an answer.
    else if (!/^#\s/.test(line)) out.at(-1)!.lines.push(line);
  }
  return out
    .map(({ question, lines }) => ({ question, text: markdownToText(lines.join("\n")).trim(), blank: lines.join("\n").search(BLANK) >= 0 }))
    .filter((a) => a.text);
}

/** LinkedIn's own people search, for the user to open: Tropiciel never reads LinkedIn itself. */
export const peopleSearch = (company: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(company)}`;

export const REFERRAL_DAYS = 2;
const REFERRAL_STEP = "Sprawdź odpowiedź w sprawie polecenia";
export const isReferralStep = (job: Pick<Job, "nextStep">) => !!job.nextStep?.text.startsWith(REFERRAL_STEP);

/** The reminder after asking somebody at the company; a step the user already planned stays. */
export function referralStep(job: Pick<Job, "nextStep" | "company">, now = new Date()): Job["nextStep"] | undefined {
  if (job.nextStep) return undefined;
  const day = new Date(now);
  day.setDate(day.getDate() + REFERRAL_DAYS);
  return { text: `${REFERRAL_STEP} (${job.company})`, date: localDay(day) };
}

/** A short request to someone the user knows there, to be made personal before it goes out. */
export function referralDraft(job: Pick<Job, "title" | "company" | "url">): string {
  return `Cześć, widzę, że ${job.company} szuka osoby na stanowisko ${job.title}: ${job.url}\nChcę tam aplikować. Czy możesz mnie polecić albo powiedzieć, kto prowadzi tę rekrutację? CV wyślę od razu. Dzięki!`;
}
