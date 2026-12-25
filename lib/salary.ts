import type { Contract, Period, Salary } from "./types";

/** Working hours / days in a month, as Polish portals count them. */
const PER_MONTH: Record<Period, number> = { hour: 168, day: 21, month: 1, year: 1 / 12 };

/** PLN per unit; filled from NBP at scan time, these are fallbacks. */
export const FALLBACK_RATES: Record<string, number> = { PLN: 1, EUR: 4.25, USD: 3.7, GBP: 4.9, CHF: 4.55 };

export function currencyCode(raw: string | undefined): string {
  const c = (raw ?? "").trim().toUpperCase();
  if (c === "ZŁ" || c === "ZL" || c === "PLN" || c === "") return "PLN";
  if (c === "€") return "EUR";
  if (c === "$") return "USD";
  if (c === "£") return "GBP";
  return c;
}

export function normalizeSalary(s: Salary, rates: Record<string, number> = FALLBACK_RATES): Salary {
  const rate = rates[currencyCode(s.currency)];
  if (!rate) return { ...s, currency: currencyCode(s.currency) };
  const k = PER_MONTH[s.period] * rate;
  const round = (v?: number) => (v == null ? undefined : Math.round((v * k) / 100) * 100);
  return { ...s, currency: currencyCode(s.currency), monthlyPln: { min: round(s.min), max: round(s.max) } };
}

const PERIOD_SHORT: Record<Period, string> = { hour: "/h", day: "/dzień", month: "/mies.", year: "/rok" };

function k(v: number): string {
  if (v >= 1000) return `${(v / 1000).toLocaleString("pl-PL", { maximumFractionDigits: 1 })}k`;
  return v.toLocaleString("pl-PL");
}

export function contractTag(c?: Contract, gross?: boolean): string {
  if (c === "b2b") return "B2B";
  if (c === "uop") return gross === false ? "UoP netto" : "UoP";
  if (c === "uz") return "UZ";
  return "";
}

/** "20–25k PLN/mies. B2B", with "(≈ 27–32k/mies.)" for hourly or foreign rates. */
export function formatSalary(s: Salary): string {
  const range =
    s.min != null && s.max != null && s.min !== s.max
      ? `${k(s.min)}–${k(s.max)}`
      : s.min != null
        ? `od ${k(s.min)}`
        : s.max != null
          ? `do ${k(s.max)}`
          : "?";
  let out = `${range} ${s.currency}${PERIOD_SHORT[s.period]}`;
  const m = s.monthlyPln;
  if (m && (s.period !== "month" || s.currency !== "PLN") && (m.min || m.max)) {
    const mr = m.min && m.max && m.min !== m.max ? `${k(m.min)}–${k(m.max)}` : k((m.min || m.max)!);
    out += ` (≈ ${mr} PLN/mies.)`;
  }
  const tag = contractTag(s.contract, s.gross);
  return tag ? `${out} ${tag}` : out;
}

/** The best monthly PLN range across an offer's contracts. */
export function bestMonthly(salaries: Salary[]): { min?: number; max?: number } | undefined {
  let best: { min?: number; max?: number } | undefined;
  for (const s of salaries) {
    const m = s.monthlyPln;
    if (!m || (m.min == null && m.max == null)) continue;
    if (!best || (m.max ?? m.min ?? 0) > (best.max ?? best.min ?? 0)) best = m;
  }
  return best;
}

/** A range in the offer's own text: "369 400 zł—584 300 zł", "296,000 - 444,000 PLN". */
const TEXT_RANGE = /(\d{1,3}(?:[\s.,]\d{3})+|\d{4,7})\s*(?:zł|pln)?\s*(?:-|–|—|do|to)\s*(\d{1,3}(?:[\s.,]\d{3})+|\d{4,7})\s*(?:zł|pln)/gi;

/**
 * Some portals show only the bottom of the range ("od 30 700 zł") while the description names both ends. Fills in the
 * top, but only from a range that starts at the amount already known, per month or per year.
 */
export function completeFromText(salaries: Salary[], text: string): Salary[] {
  const amount = (s: string) => Number(s.replace(/\D/g, ""));
  const ranges = [...text.matchAll(TEXT_RANGE)].map((m) => ({ min: amount(m[1]), max: amount(m[2]) })).filter((r) => r.max > r.min && r.max < r.min * 4);
  return salaries.map((s) => {
    if (s.min == null || s.max != null || s.currency !== "PLN" || s.period !== "month") return s;
    for (const months of [1, 12]) {
      const hit = ranges.find((r) => Math.abs(r.min / months - s.min!) <= s.min! * 0.01);
      if (hit) return normalizeSalary({ ...s, max: Math.round(hit.max / months / 100) * 100 });
    }
    return s;
  });
}

/**
 * Parses salary text the way Polish portals print it:
 * "160–230 zł netto (+ VAT) / godz.", "15 000 - 20 000 PLN brutto / mies.", "25 000 zł brutto / mies."
 */
export function parseSalaryText(text: string, contractHint?: Contract): Salary | undefined {
  const raw = text.replace(/\s/g, " ").toLowerCase();
  // Digits that are not money: the 2 of "B2B", "+ 23% VAT", "40 h/tydz.".
  const t = raw.replace(/\bb2b\b/g, " ").replace(/\d+(?:[.,]\d+)?\s*%/g, " ").replace(/\d+\s*(?:h|godz\.?|godzin)\s*(?:\/|na|w)\s*tydz\S*/g, " ");
  const found = [...t.matchAll(/(\d[\d ]*(?:[.,]\d+)*)\s*(k\b|tys)?/g)].map((m) => ({ n: amount(m[1]), thousands: !!m[2] })).filter((x) => x.n > 0);
  if (!found.length) return undefined;
  // "20-25k": the "k" belongs to both ends.
  const thousands = found.slice(0, 2).some((x) => x.thousands);
  const nums = found.map((x) => (x.thousands || (thousands && x.n < 1000) ? x.n * 1000 : x.n));
  const currency = /€|eur/.test(t) ? "EUR" : /\$|usd/.test(t) ? "USD" : /£|gbp/.test(t) ? "GBP" : "PLN";
  const named: Period | undefined = /godz|\/ ?h\b|hour|\/ ?hr\b|hr\./.test(t)
    ? "hour"
    : /dzie|day|\/ ?md\b/.test(t)
      ? "day"
      : /rok|rocz|year|annual/.test(t)
        ? "year"
        : /mies|month/.test(t)
          ? "month"
          : undefined;
  // "160 zł" without a period cannot be a month's pay.
  const period = named ?? (currency === "PLN" && Math.max(...nums.slice(0, 2)) < 1000 ? "hour" : "month");
  const gross = /brutto|gross/.test(t) ? true : /netto|net\b/.test(t) ? false : undefined;
  const b2b = /vat|b2b/.test(raw);
  const uop = /\buop\b|umow\S* o prac/.test(raw);
  // One amount for both contracts does not say which one it is for.
  const contract: Contract | undefined = b2b && uop ? contractHint : b2b ? "b2b" : uop ? "uop" : contractHint;
  // One number with "od" / "from" is only the bottom of the range, with "do" / "up to" only the top.
  if (nums.length === 1) {
    if (/(^|[^\p{L}])(od|from)\s*[€$£]?\s*\d/u.test(t)) return { min: nums[0], currency, period, gross, contract };
    if (/(^|[^\p{L}])(do|up to)\s*[€$£]?\s*\d/u.test(t)) return { max: nums[0], currency, period, gross, contract };
  }
  // A smaller second number is something else (a bonus, days off), not the top of the range.
  return { min: nums[0], max: nums[1] >= nums[0] ? nums[1] : nums[0], currency, period, gross, contract };
}

/** "20 000", "20.000", "90,000" and "18 000,50" as numbers. */
function amount(s: string): number {
  const compact = s.replace(/ /g, "");
  const grouped = compact.match(/^(\d{1,3}(?:[.,]\d{3})+)([.,]\d{1,2})?$/);
  return grouped ? Number(grouped[1].replace(/[.,]/g, "") + (grouped[2] ?? "").replace(",", ".")) : Number(compact.replace(",", "."));
}

/** A range saved by an earlier version that misread the text (a top of 2 from "B2B", 25 zł a month from "25k"). */
export const isBrokenSalary = (s: Salary) => (s.min != null && s.max != null && s.max < s.min) || (!!s.monthlyPln && !s.monthlyPln.max && !s.monthlyPln.min);
