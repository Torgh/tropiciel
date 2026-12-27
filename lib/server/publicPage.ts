import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { fetchText } from "./http";

/** Addresses of this computer, the home or company network and other special uses: no job page is there. */
const PRIVATE = { ipv4: new BlockList(), ipv6: new BlockList() };
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) PRIVATE.ipv4.addSubnet(net, bits, "ipv4");
// Also IPv4 written as IPv6 (::ffff:0:0/96, 64:ff9b::/96), which would lead around the list above. In a list of its own:
// a BlockList compares plain IPv4 with ::ffff:0:0/96 too, and would refuse every address.
for (const [net, bits] of [["::", 127], ["::ffff:0:0", 96], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.ipv6.addSubnet(net, bits, "ipv6");

export const isPublicAddress = (ip: string): boolean => {
  const version = isIP(ip);
  if (!version) return false;
  const family = version === 6 ? "ipv6" : "ipv4";
  return !PRIVATE[family].check(ip, family);
};

/** Throws unless the link leads to the public internet: a link in an offer must not reach the router or another local app. */
export async function assertPublic(link: string): Promise<void> {
  const { protocol, hostname } = new URL(link);
  if (protocol !== "https:" && protocol !== "http:") throw new Error("link musi zaczynać się od https://");
  const host = hostname.replace(/^\[|\]$/g, "");
  const found = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!found.length || !found.every(isPublicAddress)) throw new Error("ten link prowadzi do sieci lokalnej, a nie do strony z ofertą");
}

const REDIRECTS = 5;

/** A page from a link that came with an offer or from the user. Every redirect is checked like the link itself. */
export async function fetchPage(link: string): Promise<string> {
  let url = link;
  for (let i = 0; i <= REDIRECTS; i++) {
    await assertPublic(url);
    const next: { to?: string } = {};
    const text = await fetchText(url, { redirect: "manual" }, 20_000, next);
    if (!next.to) return text;
    url = new URL(next.to, url).href;
  }
  throw new Error("zbyt wiele przekierowań");
}
