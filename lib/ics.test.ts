import { describe, expect, it } from "vitest";
import { nextStepIcs } from "./ics";

const job = { id: "a1", title: "Engineering Manager", company: "Acme, Inc.", url: "https://x/1" };

describe("nextStepIcs", () => {
  it("writes an hour-long event in local time, over midnight too", () => {
    const ics = nextStepIcs({ ...job, nextStep: { text: "Rozmowa; etap 1", date: "2026-12-31", time: "23:30" } }, 0)!;
    expect(ics).toContain("DTSTART:20261231T233000\r\nDTEND:20270101T003000\r\n");
    expect(ics).toContain("SUMMARY:Rozmowa\\; etap 1 (Acme\\, Inc.)");
    expect(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });

  it("is an all-day event without an hour, and nothing without a date", () => {
    expect(nextStepIcs({ ...job, nextStep: { text: "Zadanie", date: "2026-12-31" } }, 0)).toContain("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101");
    expect(nextStepIcs({ ...job, nextStep: { text: "Zadanie" } })).toBeUndefined();
  });
});
