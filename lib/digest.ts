import { sendQueue, type Todo } from "./jobs";
import { SOURCE_LABEL, type Job, type MorningRecord, type ScanRecord } from "./types";

const GOOD = 70;

/** The first line of a fresh good offer: "82 · Java Developer, Acme". */
const hotLine = (j: Job) => `${j.fit ? `${j.fit.score} · ` : ""}${j.title}, ${j.company}`;

/**
 * The morning in a few lines, for the Windows notification; undefined when there is nothing to say. A `later` run of the
 * same day speaks up only about new good offers (`hot`).
 */
export function digest(jobs: Job[], todos: Todo[], added: number, errors: string[], now = Date.now(), run: { hot?: Job[]; later?: boolean } = {}): { title: string; lines: string[] } | undefined {
  const real = jobs.filter((j) => !j.demo);
  const fresh = real.filter((j) => j.status === "new");
  const good = fresh.filter((j) => (j.fit?.score ?? 0) >= GOOD).length;
  const queue = sendQueue(real, now);
  const followUps = todos.filter((t) => t.kind === "follow_up").length;
  const dated = todos.filter((t) => t.kind === "next_step" || t.kind === "debrief" || t.kind === "decide").length;
  const lines = [
    added && `Nowe dziś: ${added}, w Skrzynce ${fresh.length}`,
    queue.length && `Do wysłania: ${queue.length} (z gotowym CV: ${queue.filter((q) => q.ready).length})`,
    followUps && `Do przypomnienia się: ${followUps}`,
    dated && `Zaplanowane na dziś: ${dated}`,
    errors.length && `Problem: ${errors[0]}`,
  ].filter((l): l is string => !!l);
  const hot = run.hot ?? [];
  if (hot.length) {
    const title = hot.length === 1 ? "Tropiciel: świeża dobra oferta" : `Tropiciel: świeże dobre oferty: ${hot.length}`;
    return { title, lines: [...hot.slice(0, 2).map(hotLine), ...(run.later ? [] : lines)].slice(0, 4) };
  }
  if (run.later || !lines.length) return undefined;
  return { title: good ? `Tropiciel: oferty z oceną ${GOOD}+: ${good}` : "Tropiciel: plan na dziś", lines: lines.slice(0, 3) };
}

/** What went wrong lately with the scan or the morning run, for the start screen. */
export function runProblems(last: ScanRecord | undefined, morning: MorningRecord | undefined, now: number): string[] {
  const scan = (last?.results ?? []).filter((r) => r.error).map((r) => `${SOURCE_LABEL[r.source]}: ${r.error}`);
  const at = last ? Date.parse(last.at) : 0;
  // A later manual scan that worked makes an earlier failure old news.
  const run = morning && Date.parse(morning.at) >= at ? morning.errors.filter((e) => !scan.includes(e)) : [];
  const days = Math.floor((now - at) / 86_400_000);
  // Only for those who had the morning run at all.
  const silent = morning && last && days >= 2 ? [`Automatyczny skan nie działał od ${days} dni`] : [];
  return [...silent, ...run, ...scan];
}
