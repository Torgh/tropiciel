import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { changedLines, checkCv, cvProblems, estimatePages, figuresOf, hasTerm, isCompact, newWording } from "./cvCheck";
import { fold } from "./jobs";

const long = fs.readFileSync(path.join(__dirname, "../test/fixtures/cv-pl.md"), "utf8");
const own = {
  cvText: "Jan Testowy\n+48 600-000-000 jan.testowy@example.com\nLed a team of 14 people, 2021 - now. Releases from 2 days to 15 minutes. Budget 20 000 PLN. Mentoring, Kafka.",
  skills: ["Java"],
};
const check = (cv: string, over: object = {}) => checkCv({ skills: [], documents: { cv: { markdown: cv, updatedAt: "" } }, ...over }, own)!;
const HEAD = "# Jan Testowy\n\n+48 600 000 000 | jan.testowy@example.com\n\n";

describe("CV check", () => {
  it("estimates the length of the print view", () => {
    // Printed from Chrome this one takes a page and a half.
    expect(estimatePages(long)).toBeGreaterThanOrEqual(1.4);
    expect(estimatePages(long)).toBeLessThanOrEqual(1.7);
    expect(cvProblems(check(HEAD + long + long)).join()).toMatch(/skróć je do 2/);
  });

  it("lays a CV of just over two pages out tighter, but still flags a longer one", () => {
    const point = "\n- Kierowanie zespołem programistów i współpraca z dyrektorami produktu nad planem rozwoju";
    const over = long + point.repeat(22);
    expect(isCompact(long)).toBe(false);
    expect(estimatePages(over, false)).toBeGreaterThan(2);
    expect(isCompact(over)).toBe(true);
    expect(estimatePages(over)).toBeLessThanOrEqual(2);
    expect(estimatePages(long + point.repeat(60))).toBeGreaterThan(2);
  });

  it("reads figures, but not phone numbers and links", () => {
    expect(figuresOf("20 000 zł, 1,5 roku, 10–15 osób, 2010-2012, +48 600 000 000, https://x.dev/123, C1, B2B, v2")).toEqual(["20000", "1.5", "10", "15", "2010", "2012"]);
  });

  it("reads the year of a date and thousands with a comma", () => {
    expect(figuresOf("03.2018-05.2021, 15.03.2022, 04/2023, 1,000 USD, 99,9%")).toEqual(["2018", "2021", "2022", "2023", "1000", "99.9"]);
  });

  it("points at figures the user's own CV does not have", () => {
    const c = check(`${HEAD}- Zespół 14-osobowy od 2021, budżet 20 000 zł\n- Wydania szybsze o 40%`);
    expect(c.newFigures).toEqual([{ figure: "40", line: "Wydania szybsze o 40%" }]);
    expect(c.lostContact).toEqual([]);
  });

  it("notices lost contact data and blanks in any document", () => {
    const c = check("# Jan Testowy", { documents: { cv: { markdown: "# Jan Testowy", updatedAt: "" }, answers: { markdown: "## Start\n[do uzupełnienia]", updatedAt: "" } } });
    expect(c.lostContact).toEqual(["e-mail", "telefon"]);
    expect(c.blanks).toBe(1);
  });

  it("sorts the offer's keywords into present, addable and missing", () => {
    const c = check(`${HEAD}- Prowadzę mentoring, Java`, { skills: ["Java", "Kafka"], keywords: ["mentoringu", "kafka", "DORA metrics"] });
    expect(c.keywords).toEqual({ present: ["mentoringu", "Java"], addable: ["Kafka"], missing: ["DORA metrics"] });
  });

  it("lists the lines two versions do not share", () => {
    expect(changedLines("# Jan\n\n- a\n- **b**", "# Jan\n\n- b\n- c")).toEqual({ added: ["c"], removed: ["a"] });
  });

  it("matches whole terms in their Polish endings", () => {
    const text = fold("Zarządzanie zespołami, C++ i JavaScript");
    expect(hasTerm(text, "zarządzania zespołami")).toBe(true);
    expect(hasTerm(text, "C++")).toBe(true);
    expect(hasTerm(text, "Java")).toBe(false);
  });

  it("marks new wording only when both are in one language", () => {
    const text = "Kierowanie zespołem programistów. Planowanie sprintów i wydań. Rekrutacja oraz oceny pracowników.";
    const marked = newWording("- Kierowanie zespołem programistów, planowanie wydań\n- Rekrutacja oraz oceny pracowników, planowanie sprintów\n- Negocjacje umów handlowych z dostawcami", text);
    expect([...marked!]).toEqual(["Negocjacje umów handlowych z dostawcami"]);
    expect(newWording("- Hiring and performance reviews of engineers", text)).toBeUndefined();
  });
});
