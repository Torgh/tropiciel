import { describe, expect, it } from "vitest";
import { answersOf, isReferralStep, peopleSearch, referralStep } from "./send";

describe("send page", () => {
  it("splits the form answers by question", () => {
    expect(answersOf("# Odpowiedzi\n\n## Kiedy **start**?\nZa 3 miesiące\n\n### Oczekiwania\n[do uzupełnienia]\n\n## Puste\n")).toEqual([
      { question: "Kiedy start?", text: "Za 3 miesiące", blank: false },
      { question: "Oczekiwania", text: "[do uzupełnienia]", blank: true },
    ]);
    expect(answersOf("Bez nagłówków")).toEqual([{ question: undefined, text: "Bez nagłówków", blank: false }]);
  });

  it("reminds about a referral without touching a planned step", () => {
    const step = referralStep({ company: "Acme" }, new Date(2026, 11, 30, 12))!;
    expect(step.date).toBe("2027-01-01");
    expect(isReferralStep({ nextStep: step })).toBe(true);
    const planned = { company: "Acme", nextStep: { text: "Rozmowa", date: "2026-12-31" } };
    expect(referralStep(planned)).toBeUndefined();
    expect(isReferralStep(planned)).toBe(false);
  });

  it("escapes the company in the search address", () => {
    expect(peopleSearch("A&B Sp. z o.o.")).toBe("https://www.linkedin.com/search/results/people/?keywords=A%26B%20Sp.%20z%20o.o.");
  });
});
