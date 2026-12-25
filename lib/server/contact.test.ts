import { describe, expect, it } from "vitest";
import { contactInText } from "./jobOps";

describe("contact in an offer", () => {
  it("takes the recruiter's address, not the data protection one", () => {
    expect(contactInText("Administratorem danych jest Acme, iod@acme.pl. CV wyślij na anna.nowak@acme.pl.")).toEqual({ email: "anna.nowak@acme.pl" });
    expect(contactInText("Questions: jobs@acme.com, privacy: dataprivacy@acme.com")).toEqual({ email: "jobs@acme.com" });
    expect(contactInText("RODO: ochrona.danych@acme.pl, noreply@acme.pl")).toBeUndefined();
    expect(contactInText("Aplikuj przez formularz")).toBeUndefined();
  });
});
