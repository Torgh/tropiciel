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
  /** The answer as Markdown and the line it starts after, for putting an edited one back. */
  source: string;
  from: number;
}

const linesIn = (md: string) => md.replace(/\r\n/g, "\n").split("\n");

/** The form answers one by one: the document has a heading per question. */
export function answersOf(md: string): Answer[] {
  const out: { question?: string; lines: string[]; from: number }[] = [{ lines: [], from: 0 }];
  for (const [n, line] of linesIn(md).entries()) {
    const heading = line.match(/^#{2,4}\s+(.+)/);
    if (heading) out.push({ question: markdownToText(heading[1]).trim(), lines: [], from: n + 1 });
    // The title of the document is not an answer.
    else if (!/^#\s/.test(line)) out.at(-1)!.lines.push(line);
  }
  return out
    .map(({ question, lines, from }) => ({ question, text: markdownToText(lines.join("\n")).trim(), blank: lines.join("\n").search(BLANK) >= 0, source: lines.join("\n").trim(), from }))
    .filter((a) => a.text);
}

/** The document with one answer changed; undefined when the document has changed meanwhile. */
export function withAnswer(md: string, answer: Pick<Answer, "source" | "from">, text: string): string | undefined {
  return replaced(md, answer.source, text.trim(), answer.from);
}

/** Lines of a document that still have a "[do uzupełnienia]". */
export function blankLines(md: string): { line: string; from: number }[] {
  return linesIn(md).flatMap((line, from) => (line.search(BLANK) >= 0 ? [{ line, from }] : []));
}

export const withLine = (md: string, blank: { line: string; from: number }, text: string) => replaced(md, blank.line, text.replace(/\s*\n\s*/g, " ").trim(), blank.from);

/** Replaces the first `old` at or after a line. */
function replaced(md: string, old: string, text: string, from: number): string | undefined {
  const lines = linesIn(md);
  const head = lines.slice(0, from).join("\n") + (from ? "\n" : "");
  const tail = lines.slice(from).join("\n");
  const at = tail.indexOf(old);
  // Only empty lines may stand before it: anything else means that the lines have moved.
  if (!old || at < 0 || tail.slice(0, at).trim()) return undefined;
  return head + tail.slice(0, at) + text + tail.slice(at + old.length);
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
