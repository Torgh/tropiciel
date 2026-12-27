import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addOffer } from "./addOffer";
import { readDb } from "./store";

// No real DNS in tests.
vi.mock("node:dns/promises", () => ({ lookup: async () => [{ address: "93.184.215.14", family: 4 }] }));

const before = process.env.TROPICIEL_HOME;
let home: string;
let asked: string[];
const page = (over: object = {}) =>
  `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", title: "Java Developer", hiringOrganization: { name: "Fikcyjna" }, description: "Opis", ...over })}</script>`;

beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), "tropiciel-add-"));
  process.env.TROPICIEL_HOME = home;
  asked = [];
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(String(url));
    return /^([a-z]+\.)?example\.com$/.test(new URL(url).hostname) ? new Response(page()) : new Response("", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  fs.rmSync(home, { recursive: true, force: true });
});
afterAll(() => {
  if (before === undefined) delete process.env.TROPICIEL_HOME;
  else process.env.TROPICIEL_HOME = before;
});

describe("addOffer", () => {
  it("reads a link, and opens the same card the second time", async () => {
    const { id } = await addOffer({ url: "https://example.com/oferta" });
    expect(readDb().jobs[id!]).toMatchObject({ title: "Java Developer", company: "Fikcyjna", status: "new" });
    expect((await addOffer({ url: "https://example.com/oferta" })).id).toBe(id);
    expect(Object.keys(readDb().jobs)).toHaveLength(1);
  });

  it("never fetches a portal that blocks it, and takes the typed offer instead", async () => {
    const url = "https://www.pracuj.pl/praca/x,oferta,1";
    expect(await addOffer({ url })).toEqual({ reason: expect.stringMatching(/blokuje/) });
    const { id } = await addOffer({ url, offer: { title: "Senior Java Developer", company: "Fikcyjna", location: "Kraków, hybrydowo", salary: "20-25k B2B", description: "Pisz: praca@firma.example" } });
    expect(asked.filter((u) => u.includes("pracuj"))).toEqual([]);
    expect(readDb().jobs[id!]).toMatchObject({ url, source: "pracuj", workMode: "hybrid", seniority: "senior", contact: { email: "praca@firma.example" }, salaries: [{ min: 20000, max: 25000 }] });
  });

  it("refuses what is not an offer", async () => {
    await expect(addOffer({ url: "file:///c:/x" })).rejects.toThrow(/https/);
    await expect(addOffer({ offer: { title: "Dev" } })).rejects.toThrow(/firmę/);
  });
});
