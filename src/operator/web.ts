import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** Addresses inside a home, office or cloud network. A web page must never lead the operator there. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const)
  PRIVATE.addSubnet(net, bits, "ipv6");

const LOCAL_NAME = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|arpa|test|invalid|example|onion)$/i;
const UNSUITABLE_NAME = /\.(xxx|adult|porn|sex|sexy|bet|casino|poker)$/i;

export function isPrivateAddress(address: string): boolean {
  const mapped = address.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  const plain = mapped ?? address;
  const family = isIP(plain);
  return family === 0 || PRIVATE.check(plain, family === 6 ? "ipv6" : "ipv4");
}

/** The part of the rule that needs no network: a normal, secure, public web address. */
export function isWebAddress(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  return (
    host.includes(".") &&
    !host.startsWith("[") &&
    isIP(host) === 0 &&
    !LOCAL_NAME.test(host) &&
    !UNSUITABLE_NAME.test(host)
  );
}

const known = new Map<string, { ok: Promise<boolean>; until: number }>();

/** Does the name lead to the public internet? A public-looking name can point at a private machine. */
export function isPublicHost(host: string): Promise<boolean> {
  const name = host
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (isIP(name)) return Promise.resolve(!isPrivateAddress(name));
  if (LOCAL_NAME.test(name) || !name.includes(".")) return Promise.resolve(false);
  const saved = known.get(name);
  if (saved && saved.until > Date.now()) return saved.ok;
  const ok = lookup(name, { all: true }).then(
    (found) => found.length > 0 && found.every(({ address }) => !isPrivateAddress(address)),
    () => false,
  );
  if (known.size > 2000) known.clear();
  known.set(name, { ok, until: Date.now() + 60_000 });
  return ok;
}

/** Tidies an address the model wrote. Returns null if the operator may not open it. */
export function cleanAddress(raw: string): string | null {
  const text = raw.trim().replace(/^http:\/\//i, "https://");
  const full = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  return isWebAddress(full) ? new URL(full).href : null;
}

/** A short page that turns visitors away. We respect it and use another website. */
export function turnsRobotsAway(text: string): boolean {
  return (
    text.length < 900 &&
    /captcha|not a (ro)?bot|unusual traffic|automated (queries|access)|access denied|403 forbidden|^\s*forbidden\s*$|verify (that )?you are human|checking your browser|web page blocked|request (was |has been )?blocked|security verification|pardon our interruption/i.test(
      text,
    )
  );
}

/** All addresses of one organisation: www.uidai.gov.in and myaadhaar.uidai.gov.in are the same website. */
export function siteOf(address: string): string {
  const parts = new URL(address).hostname.toLowerCase().split(".");
  return parts
    .slice(
      /^(?:gov|nic|co|org|net|ac|edu|res|com)$/.test(parts.at(-2) ?? "") && (parts.at(-1)?.length ?? 0) === 2 ? -3 : -2,
    )
    .join(".");
}

/** Websites that turned us away in the last hours. Asking them again only costs the caller time. */
const away = new Map<string, number>();
const AWAY_MS = 6 * 3_600_000;
export function turnedAway(address: string): void {
  if (away.size > 500) away.clear();
  away.set(siteOf(address), Date.now() + AWAY_MS);
}
export const wasTurnedAway = (address: string): boolean => (away.get(siteOf(address)) ?? 0) > Date.now();

/** The best pages first, but not more than two of one website before another one had its turn, and those that refuse us last. */
export function mixed<Page extends { url: string }>(pages: Page[]): Page[] {
  const often = new Map<string, number>();
  const rank = new Map(
    pages.map((page) => {
      const site = siteOf(page.url);
      often.set(site, (often.get(site) ?? 0) + 1);
      return [page, wasTurnedAway(page.url) ? 2 : often.get(site)! > 2 ? 1 : 0] as const;
    }),
  );
  const sorted = pages.toSorted((a, b) => rank.get(a)! - rank.get(b)!);
  const open = sorted.filter((page) => rank.get(page)! < 2);
  return open.length ? open : sorted;
}
