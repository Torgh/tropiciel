import { allSteps } from "./steps";
import type { Job } from "./types";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/([;,])/g, "\\$1").replace(/\r?\n/g, "\\n");
const pad = (n: number) => String(n).padStart(2, "0");

/** iCalendar lines are at most 75 bytes; longer ones continue after a line break and a space. */
function foldLine(line: string): string {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (bytes + n > 74) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  return [...out, cur].join("\r\n ");
}

/**
 * The next step as a calendar event: an hour long at its time (local, whatever the calendar's zone), or all day.
 * undefined when it has no date.
 */
export function nextStepIcs(job: Pick<Job, "id" | "title" | "company" | "nextStep" | "moreSteps" | "contact" | "url">, now = Date.now(), index = 0): string | undefined {
  const step = allSteps(job)[index];
  if (!step?.date || !/^\d{4}-\d{2}-\d{2}$/.test(step.date)) return undefined;
  // Calendar arithmetic in UTC only to roll over midnight; the values are written without a zone.
  const at = new Date(`${step.date}T${step.time ?? "00:00"}:00Z`);
  const stamp = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00`;
  const later = (ms: number) => stamp(new Date(at.getTime() + ms));
  const when = step.time
    ? [`DTSTART:${stamp(at)}`, `DTEND:${later(3_600_000)}`]
    : [`DTSTART;VALUE=DATE:${stamp(at).slice(0, 8)}`, `DTEND;VALUE=DATE:${later(86_400_000).slice(0, 8)}`];
  const who = [job.contact?.name, job.contact?.email, job.contact?.phone].filter(Boolean).join(", ");
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Tropiciel//PL",
      "BEGIN:VEVENT",
      `UID:${job.id}-${step.date}${index ? `-${index}` : ""}@tropiciel`,
      `DTSTAMP:${stamp(new Date(now))}Z`,
      ...when,
      `SUMMARY:${esc(`${step.text} (${job.company})`)}`,
      `DESCRIPTION:${esc([`${job.title}, ${job.company}`, who && `Kontakt: ${who}`, job.url].filter(Boolean).join("\n"))}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(step.text)}`,
      `TRIGGER:${step.time ? "-PT1H" : "-PT15H"}`,
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(foldLine)
      .join("\r\n") + "\r\n"
  );
}
