import { describe, expect, it } from "vitest";
import { contactFrom, contactInText } from "./jobOps";

describe("contact in an offer", () => {
  it("takes the recruiter's address, not the data protection one", () => {
    expect(contactInText("Administratorem danych jest Acme, iod@acme.pl. CV wyślij na anna.nowak@acme.pl.")).toEqual({ email: "anna.nowak@acme.pl" });
    expect(contactInText("Questions: jobs@acme.com, privacy: dataprivacy@acme.com")).toEqual({ email: "jobs@acme.com" });
    expect(contactInText("RODO: ochrona.danych@acme.pl, noreply@acme.pl")).toBeUndefined();
    expect(contactInText("Aplikuj przez formularz")).toBeUndefined();
  });
});

describe("contact from a sender", () => {
  it("takes a person, not an automatic sender", () => {
    expect(contactFrom('"Anna Nowak" <anna.nowak@acme.pl>')).toEqual({ email: "anna.nowak@acme.pl", name: "Anna Nowak" });
    for (const from of ["no-reply@acme.pl", "Acme <jobs@acme.pl>", "Acme <acme@mail.greenhouse.io>", "x@pracuj.pl", undefined]) expect(contactFrom(from)).toBeUndefined();
  });

  it("reads a hostile text quickly", () => {
    const start = Date.now();
    for (const text of ["+".repeat(50_000), "@a".repeat(25_000), "<".repeat(50_000)]) {
      contactFrom(text);
      contactInText(text);
    }
    expect(Date.now() - start).toBeLessThan(2000);
  });
});
