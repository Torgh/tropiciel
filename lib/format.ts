import type { Fit } from "./types";

export function ago(iso?: string, now = Date.now()): string {
  if (!iso) return "";
  const d = Math.floor((now - Date.parse(iso)) / 86_400_000);
  if (d <= 0) return "dziś";
  if (d === 1) return "wczoraj";
  return `${d} d temu`;
}

export function agoTime(iso?: string, now = Date.now()): string {
  if (!iso) return "";
  const min = Math.floor((now - Date.parse(iso)) / 60_000);
  if (min < 1) return "przed chwilą";
  if (min < 60) return `${min} min temu`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h temu`;
  return ago(iso, now);
}

/** Today's date where the user is (toISOString would give yesterday's just after midnight). */
export function localDay(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The Polish form for a number: 1 oferta, 2 oferty, 5 ofert, 12 ofert, 22 oferty. */
export function plural(n: number, one: string, few: string, many: string): string {
  if (n === 1) return one;
  const last = n % 10;
  const teen = n % 100 >= 12 && n % 100 <= 14;
  return last >= 2 && last <= 4 && !teen ? few : many;
}

export const newOffers = (n: number) => `${n} ${plural(n, "nowa oferta", "nowe oferty", "nowych ofert")}`;

export const fitClass = (fit?: Fit) => fit?.verdict ?? "stack";

/** "java, kotlin , spring" → ["java", "kotlin", "spring"] */
export const splitList = (s: string) =>
  s
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
