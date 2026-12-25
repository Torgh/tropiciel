import { describe, expect, it } from "vitest";
import { bestMonthly, completeFromText, formatSalary, normalizeSalary, parseSalaryText } from "./salary";

describe("salary", () => {
  it("normalises hourly B2B rates to a monthly PLN range", () => {
    const s = normalizeSalary({ min: 140, max: 160, currency: "PLN", period: "hour", contract: "b2b" });
    expect(s.monthlyPln).toEqual({ min: 23500, max: 26900 });
    expect(formatSalary(s)).toBe("140–160 PLN/h (≈ 23,5k–26,9k PLN/mies.) B2B");
  });

  it("converts foreign currencies with the given rates", () => {
    const s = normalizeSalary({ min: 5000, max: 6000, currency: "€", period: "month" }, { PLN: 1, EUR: 4 });
    expect(s.currency).toBe("EUR");
    expect(s.monthlyPln).toEqual({ min: 20000, max: 24000 });
  });

  it("parses Polish salary texts", () => {
    expect(parseSalaryText("160–230 zł netto (+ VAT) / godz.")).toEqual({
      min: 160,
      max: 230,
      currency: "PLN",
      period: "hour",
      gross: false,
      contract: "b2b",
    });
    expect(parseSalaryText("15 000 - 20 000 PLN brutto / mies.", "uop")).toMatchObject({
      min: 15000,
      max: 20000,
      period: "month",
      gross: true,
      contract: "uop",
    });
    expect(parseSalaryText("bez widełek")).toBeUndefined();
  });

  it("keeps an open-ended range open", () => {
    expect(parseSalaryText("From 24 600 PLN", "uop")).toEqual({ min: 24600, currency: "PLN", period: "month", contract: "uop", gross: undefined });
    expect(parseSalaryText("od 20 000 zł")?.max).toBeUndefined();
    expect(parseSalaryText("do 30 000 zł brutto")).toMatchObject({ max: 30000, gross: true });
    expect(parseSalaryText("do 30 000 zł brutto")?.min).toBeUndefined();
    expect(parseSalaryText("od 20 000 do 25 000 zł")).toMatchObject({ min: 20000, max: 25000 });
    expect(parseSalaryText("25 000 zł")).toMatchObject({ min: 25000, max: 25000 });
  });

  it("picks the best monthly range", () => {
    expect(
      bestMonthly([
        { currency: "PLN", period: "month", monthlyPln: { min: 10000, max: 12000 } },
        { currency: "PLN", period: "hour", monthlyPln: { min: 20000, max: 25000 } },
      ]),
    ).toEqual({ min: 20000, max: 25000 });
    expect(bestMonthly([])).toBeUndefined();
  });

  it("fills in the top of a range from the description", () => {
    const from = (min: number) => [normalizeSalary({ min, currency: "PLN", period: "month", contract: "uop" })];
    // The portal rounds the yearly amount to a month.
    expect(completeFromText(from(30700), "Typical starting salary range: 369 400 zł—584 300 zł PLN")[0]).toMatchObject({ min: 30700, max: 48700, monthlyPln: { min: 30700, max: 48700 } });
    expect(completeFromText(from(24600), "Poland base salary range: 296,000 - 444,000 PLN")[0].max).toBe(37000);
    expect(completeFromText(from(20000), "Widełki 20 000 - 25 000 zł brutto")[0].max).toBe(25000);
    // Another amount, or no range at all: left alone.
    expect(completeFromText(from(20000), "Budżet szkoleniowy 5 000 - 8 000 zł")[0].max).toBeUndefined();
    expect(completeFromText(from(20000), "bez kwot")[0].max).toBeUndefined();
  });
});
