import { describe, expect, it } from "vitest";
import { newOffers, plural } from "./format";

describe("plural", () => {
  it("picks the Polish form", () => {
    const form = (n: number) => plural(n, "oferta", "oferty", "ofert");
    expect([0, 1, 2, 4, 5, 12, 14, 21, 22, 112, 122].map(form)).toEqual(["ofert", "oferta", "oferty", "oferty", "ofert", "ofert", "ofert", "ofert", "oferty", "ofert", "oferty"]);
    expect([newOffers(1), newOffers(3), newOffers(17)]).toEqual(["1 nowa oferta", "3 nowe oferty", "17 nowych ofert"]);
  });
});
