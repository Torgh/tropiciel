import { describe, expect, it } from "vitest";
import { stageLead } from "./stage";
import type { Job } from "./types";

const NOW = Date.parse("2026-03-10T10:00:00.000Z");
const job = (over: Partial<Job>): Job => ({ id: "a", title: "a", company: "a", skills: [], salaries: [], links: [], statusChangedAt: "2026-03-08T10:00:00.000Z", ...over }) as Job;
const lead = (over: Partial<Job>) => stageLead(job(over), NOW);

describe("stageLead", () => {
  it("has one action per stage", () => {
    expect(lead({ status: "new" })).toBeUndefined();
    expect(lead({ status: "closed" })).toBeUndefined();
    expect(lead({ status: "interesting" })?.action).toBe("tailor");
    expect(lead({ status: "applying", documents: { cv: { markdown: "x", updatedAt: "" } } } as Partial<Job>)?.action).toBe("send");
    expect(lead({ status: "applied" })).toMatchObject({ action: "wait", title: "Czekasz na odpowiedź" });
    expect(lead({ status: "applied", statusChangedAt: "2026-02-20T10:00:00.000Z" })).toMatchObject({ action: "followUp", urgent: true });
    expect(lead({ status: "offer", decideBy: "2026-03-11" })).toMatchObject({ action: "offers", title: "Odpowiedz na ofertę: jutro", urgent: false });
  });

  it("follows the interview: prepare, then write down how it went", () => {
    const step = (date: string, text = "Rozmowa techniczna") => lead({ status: "interview", nextStep: { text, date, time: "10:00" } });
    expect(step("2026-03-12")).toMatchObject({ action: "prep", sub: "za 2 dni, 10:00" });
    expect(step("2026-03-09")).toMatchObject({ action: "debrief", sub: "Rozmowa techniczna · 1 dzień temu" });
    expect(step("2026-03-09", "Zadanie domowe")).toMatchObject({ action: "step", urgent: true });
    expect(lead({ status: "interview", statusChangedAt: "2026-02-10T10:00:00.000Z", nextStep: { text: "Rozmowa techniczna", date: "2026-02-20" } })).toMatchObject({ action: "followUp", title: "Zapytaj o decyzję po rozmowie" });
    expect(lead({ status: "interview" })?.action).toBe("plan");
  });
});
