import { fold } from "./jobs";
import { isConsent, markdownToText, parseMarkdown, type Block, type Inline } from "./markdown";
import type { AppDoc, Job } from "./types";

/**
 * Checks a tailored CV before it is sent, without a model: length, blanks, contact data, figures the user's own CV does not
 * have, and the offer's keywords. It points at things to look at; whether a sentence is true only the user can say.
 */

export const MAX_PAGES = 2;

export interface KeywordCheck {
  /** In the tailored CV. */
  present: string[];
  /** Not there, though the user's own CV or skills have it: can be added truthfully. */
  addable: string[];
  /** In neither: a real gap. */
  missing: string[];
}

export interface CvCheck {
  /** Estimated A4 pages in the print view, e.g. 1.5. */
  pages: number;
  /** "[do uzupełnienia]" left, over all the documents of the package. */
  blanks: number;
  /** Contact data of the user's CV that the tailored one lost. */
  lostContact: string[];
  /** Figures that the user's own CV does not have, with the line they are in. */
  newFigures: { figure: string; line: string }[];
  keywords: KeywordCheck;
}

const plain = (c: Inline[]) => c.map((i) => i.text).join("");

/** Every heading, paragraph and bullet as plain text. */
export function linesOf(blocks: Block[]): string[] {
  return blocks.flatMap((b) => (b.type === "list" ? b.items.map(plain) : b.type === "rule" ? [] : isConsent(b.content) ? [] : [plain(b.content)]));
}

// The print view of a CV (.sheet.doc-cv in globals.css), in points: 10pt text on an A4 page with 13 / 16 mm margins.
const NORMAL = { line: 13.6, page: 768, chars: 118, h1: 32, h2: 37, h3: 25, gap: 4 };
/** The tighter layout (.sheet.doc-cv.compact): 9.5pt text, smaller margins and gaps. */
const COMPACT = { line: 12.3, page: 780, chars: 126, h1: 29, h2: 29, h3: 19.5, gap: 2.5 };
/** From this estimated length a CV is laid out tighter, so that a few lines do not take a third page. */
const COMPACT_FROM = 1.9;

/** How long the CV is in the print view. An estimate from the number of characters, good to a few lines. */
export function estimatePages(md: string, compact = isCompact(md)): number {
  return Math.round(measure(md, compact ? COMPACT : NORMAL) * 10) / 10;
}

export const isCompact = (md: string) => measure(md, NORMAL) > COMPACT_FROM;

function measure(md: string, size: typeof NORMAL): number {
  const rows = (c: Inline[], chars = size.chars) => Math.max(1, Math.ceil(plain(c).length / chars));
  let height = 0;
  for (const b of parseMarkdown(md)) {
    if (b.type === "heading") height += b.level === 1 ? size.h1 : b.level === 2 ? size.h2 : size.h3;
    else if (b.type === "paragraph") height += isConsent(b.content) ? 8 + 9.75 * rows(b.content, 158) : size.gap + size.line * rows(b.content);
    else if (b.type === "list") height += size.gap * 2 + b.items.reduce((h, i) => h + 1.5 + size.line * rows(i, size.chars - 3), 0);
    else height += 21;
  }
  return height / size.page;
}

/** How many "[do uzupełnienia]" the documents to be sent still have. */
export const blanksIn = (job: Pick<Job, "documents">) =>
  (["cv", "letter", "answers", "message"] as const).reduce((n, k) => n + (job.documents?.[k]?.markdown.match(BLANK)?.length ?? 0), 0);

export const BLANK = /\[(?:do uzupełnienia|to be (?:completed|filled in)|imię i nazwisko|your name)[^\]]*\]/gi;

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/;
/** A phone number: nine digits or more, with spaces or dashes between them. */
const PHONE = /\+?\d(?:[ \-()]{0,2}\d){8,13}/g;

/** Figures of a text: "20 000" is one; phone numbers, links and names such as "C1" or "B2B" do not count. */
export function figuresOf(text: string): string[] {
  const t = text
    .replace(/https?:\/\/\S+|(?:www\.|linkedin\.com|github\.com)\S*/gi, " ")
    .replace(new RegExp(EMAIL.source, "g"), " ")
    // Of a date only the year counts: "03.2021" and "March 2021" are the same.
    .replace(/(?<!\d)(?:\d{1,2}[./])?\d{1,2}[./]((?:19|20)\d\d)(?!\d)/g, "; $1; ")
    .replace(/(?<![\d.,])\d{1,3}(?:,\d{3})+(?![\d,])/g, (m) => m.replace(/,/g, ""))
    .replace(/(^|[^\d])(\d{1,3}(?:[  ]\d{3})+)(?!\d)/g, (m, before: string, n: string) => (n.replace(/\D/g, "").length < 9 ? before + n.replace(/\D/g, "") : m))
    .replace(PHONE, (m) => (m.replace(/\D/g, "").length >= 9 && !/^(19|20)\d\d\D+(19|20)\d\d/.test(m) ? " " : m));
  return [...t.matchAll(/(?<![\p{L}\d.,])\d+(?:[.,]\d+)?/gu)].map((m) => m[0].replace(",", ".").replace(/^0+(?=\d)/, ""));
}

/** Whether a text has a term, in any Polish or English ending of its longer words ("mentoring" / "mentoringu"). */
export function hasTerm(foldedText: string, term: string): boolean {
  const words = fold(term).split(" ").filter(Boolean);
  if (!words.length) return false;
  const pattern = words.map((w) => (w.length >= 6 && /^[a-z]+$/.test(w) ? `${w.slice(0, w.length - (w.length >= 8 ? 2 : 1))}[a-z]*` : w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join(" ");
  return new RegExp(`(?:^| )${pattern}(?= |$)`).test(foldedText);
}

export function checkCv(job: Pick<Job, "documents" | "skills" | "keywords">, own: { cvText?: string; skills: string[] }): CvCheck | undefined {
  const md = job.documents?.cv?.markdown;
  if (!md) return undefined;
  const docs = [job.documents?.cv, job.documents?.letter, job.documents?.answers, job.documents?.message];
  const text = markdownToText(md);
  const base = own.cvText ?? "";

  const lostContact: string[] = [];
  const email = base.match(EMAIL)?.[0];
  if (email && !text.toLowerCase().includes(email.toLowerCase())) lostContact.push("e-mail");
  const digits = (s: string) => s.replace(/\D/g, "");
  const phone = base.slice(0, 1500).match(PHONE)?.find((p) => !/^(19|20)\d\d\D/.test(p));
  if (phone && !digits(text).includes(digits(phone).slice(-9))) lostContact.push("telefon");

  const known = new Set(figuresOf(base));
  const seen = new Set<string>();
  const newFigures: CvCheck["newFigures"] = [];
  if (base) {
    for (const line of linesOf(parseMarkdown(md))) {
      for (const figure of figuresOf(line)) {
        if (known.has(figure) || seen.has(figure)) continue;
        seen.add(figure);
        newFigures.push({ figure, line });
      }
    }
  }

  const inCv = fold(text);
  const inOwn = fold(`${base} ${own.skills.join(" ")}`);
  const keywords: KeywordCheck = { present: [], addable: [], missing: [] };
  const terms = new Map([...(job.keywords ?? []), ...job.skills].map((k) => [fold(k), k.trim()]));
  for (const [key, term] of terms) {
    if (!key) continue;
    if (hasTerm(inCv, term)) keywords.present.push(term);
    else if (hasTerm(inOwn, term)) keywords.addable.push(term);
    else keywords.missing.push(term);
  }

  return { pages: estimatePages(md), blanks: docs.reduce((n, d) => n + (d?.markdown.match(BLANK)?.length ?? 0), 0), lostContact, newFigures, keywords };
}

/** What to fix before sending, one line each; empty when the check found nothing. */
export function cvProblems(c: CvCheck): string[] {
  return [
    c.pages > MAX_PAGES && `CV ma około ${c.pages.toLocaleString("pl-PL")} strony, skróć je do ${MAX_PAGES}`,
    c.blanks && `Pola do uzupełnienia w dokumentach: ${c.blanks}`,
    c.lostContact.length && `W CV brakuje danych kontaktowych: ${c.lostContact.join(", ")}`,
    c.newFigures.length && `Liczby, których nie ma w Twoim CV: ${c.newFigures.map((f) => f.figure).join(", ")}`,
    c.keywords.addable.length && `Masz to w swoim CV, a nie ma w dopasowanym: ${c.keywords.addable.join(", ")}`,
  ].filter((x): x is string => !!x);
}

/** Whether the user has uploaded another CV since this one was tailored. */
export const isOutdated = (doc: Pick<AppDoc, "cvHash"> | undefined, cvHash: string | undefined) => !!doc?.cvHash && !!cvHash && doc.cvHash !== cvHash;

/** The one request of "Popraw CV" that brings a CV up to date with the user's own; any other leaves it outdated. */
export const REFRESH_CV = "Moje CV się zmieniło. Uaktualnij to dopasowane CV według nowej wersji, zachowując dopasowanie do oferty.";

/** The lines that two versions of a CV do not share. */
export function changedLines(before: string, after: string): { added: string[]; removed: string[] } {
  const [old, now] = [before, after].map((md) => linesOf(parseMarkdown(md)));
  const missingIn = (other: string[]) => (line: string) => !other.includes(line);
  return { added: now.filter(missingIn(old)), removed: old.filter(missingIn(now)) };
}

const stems = (s: string) => fold(s).split(" ").filter((w) => w.length >= 4).map((w) => w.slice(0, 5));

/**
 * The lines of a tailored CV worded unlike anything in the user's own: worth a second look. Undefined when the two are
 * in different languages, where the wording says nothing.
 */
export function newWording(md: string, cvText: string): Set<string> | undefined {
  const own = new Set(stems(cvText));
  const lines = linesOf(parseMarkdown(md)).map((line) => ({ line, words: stems(line) })).filter((l) => l.words.length >= 4);
  const share = (words: string[]) => words.filter((w) => own.has(w)).length / words.length;
  if (!lines.length || share(lines.flatMap((l) => l.words)) < 0.5) return undefined;
  return new Set(lines.filter((l) => share(l.words) < 0.5).map((l) => l.line));
}
