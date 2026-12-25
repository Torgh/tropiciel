import { describe, expect, it } from "vitest";
import { answersOf, blankLines, isReferralStep, peopleSearch, referralStep, withAnswer, withLine } from "./send";

describe("send page", () => {
  it("splits the form answers by question", () => {
    expect(answersOf("# Odpowiedzi\n\n## Kiedy **start**?\nZa 3 miesiące\n\n### Oczekiwania\n[do uzupełnienia]\n\n## Puste\n")).toMatchObject([
      { question: "Kiedy start?", text: "Za 3 miesiące", blank: false },
      { question: "Oczekiwania", text: "[do uzupełnienia]", blank: true },
    ]);
    expect(answersOf("Bez nagłówków")).toMatchObject([{ question: undefined, text: "Bez nagłówków", blank: false }]);
  });

  it("fills in one answer and leaves the rest as it is", () => {
    const md = "## A\n[do uzupełnienia]\n\n## B\n[do uzupełnienia]\n\n- **c**";
    const [a, b] = answersOf(md);
    expect(withAnswer(md, b, "20 000 zł\nbrutto ")).toBe("## A\n[do uzupełnienia]\n\n## B\n20 000 zł\nbrutto");
    expect(withAnswer(md, a, "tak")).toBe(md.replace("[do uzupełnienia]", "tak"));
    // Changed meanwhile by Claude or in another window.
    expect(withAnswer("## Nowe\ninna treść\n[do uzupełnienia]", a, "tak")).toBeUndefined();
  });

  it("finds and fills in the blank lines of other documents", () => {
    const md = "# Jan\n\nDostępność: [do uzupełnienia]\n- [to be completed]";
    const lines = blankLines(md);
    expect(lines.map((l) => l.line)).toEqual(["Dostępność: [do uzupełnienia]", "- [to be completed]"]);
    expect(withLine(md, lines[0], "Dostępność: od\nmarca")).toBe("# Jan\n\nDostępność: od marca\n- [to be completed]");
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
