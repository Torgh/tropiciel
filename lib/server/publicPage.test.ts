import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchPage, isPublicAddress } from "./publicPage";

const dns: Record<string, string[]> = { "jobs.example": ["93.184.215.14"], "inside.example": ["192.168.1.1"], "both.example": ["93.184.215.14", "10.0.0.5"] };
vi.mock("node:dns/promises", () => ({ lookup: async (host: string) => (dns[host] ?? []).map((address) => ({ address, family: 4 })) }));

let asked: string[];
let answers: Record<string, () => Response>;
const to = (location: string) => () => new Response(null, { status: 302, headers: { location } });

beforeEach(() => {
  asked = [];
  answers = {};
  vi.stubGlobal("fetch", async (url: string) => {
    asked.push(url);
    return answers[url]?.() ?? new Response("strona");
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("isPublicAddress", () => {
  it("knows this computer and local networks", () => {
    for (const ip of ["127.0.0.1", "0.0.0.0", "10.1.2.3", "172.20.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:7f00:1", "64:ff9b::7f00:1", "nie adres"]) expect(isPublicAddress(ip), ip).toBe(false);
    for (const ip of ["93.184.215.14", "172.32.0.1", "8.8.8.8", "2606:4700::1111"]) expect(isPublicAddress(ip), ip).toBe(true);
  });
});

describe("fetchPage", () => {
  it("reads a public page, also after a redirect", async () => {
    answers["https://jobs.example/stary"] = to("/nowy");
    expect(await fetchPage("https://jobs.example/stary")).toBe("strona");
    expect(asked).toEqual(["https://jobs.example/stary", "https://jobs.example/nowy"]);
  });

  it("never asks a local address, however it is written", async () => {
    for (const url of ["http://127.0.0.1:3100/api/profile", "http://2130706433/", "http://0x7f.1/", "http://[::1]:3100/", "http://[::ffff:127.0.0.1]/", "http://192.168.1.1/", "https://inside.example/", "https://both.example/"]) await expect(fetchPage(url), url).rejects.toThrow(/sieci lokalnej/);
    await expect(fetchPage("file:///C:/cv.txt")).rejects.toThrow(/https/);
    expect(asked).toEqual([]);
  });

  it("does not follow a redirect into the local network, nor one without an end", async () => {
    answers["https://jobs.example/a"] = to("http://192.168.1.1/");
    await expect(fetchPage("https://jobs.example/a")).rejects.toThrow(/sieci lokalnej/);
    expect(asked).toEqual(["https://jobs.example/a"]);
    answers["https://jobs.example/b"] = to("/b");
    await expect(fetchPage("https://jobs.example/b")).rejects.toThrow(/przekierowań/);
  });

  it("passes on what the portal answered", async () => {
    answers["https://jobs.example/x"] = () => new Response("", { status: 404 });
    await expect(fetchPage("https://jobs.example/x")).rejects.toThrow("HTTP 404");
  });
});
