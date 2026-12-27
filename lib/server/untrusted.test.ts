import { describe, expect, it } from "vitest";
import { hasTerm } from "../cvCheck";
import { fold } from "../jobs";
import type { Db } from "../types";
import { htmlToText } from "./http";
import { jobIn } from "./store";

describe("text and ids from outside", () => {
  it("finds only real offers by id", () => {
    const db = { version: 0, jobs: { a: { id: "a" } }, scans: [] } as unknown as Db;
    expect(jobIn(db, "a")).toEqual({ id: "a" });
    for (const id of ["__proto__", "constructor", "toString", "b", ""]) expect(jobIn(db, id)).toBeUndefined();
  });

  it("drops scripts, also nested ones and with an odd closing tag", () => {
    expect(htmlToText("<p>Oferta</p><script>x()</script >")).toBe("Oferta");
    expect(htmlToText("<scr<script>a</script>ipt>zly()</script><p>Oferta</p>")).toBe("Oferta");
  });

  it("takes special characters in a term literally", () => {
    expect(hasTerm(fold("Znam C++ i C#"), "C++")).toBe(true);
    expect(hasTerm(fold("Znam C"), "C++")).toBe(false);
    expect(() => hasTerm("tekst", "a\\ (b [c")).not.toThrow();
  });
});
