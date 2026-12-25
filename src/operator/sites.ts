/**
 * Where the operator is allowed to go.
 *
 * Every entry is a public page that opens without a login, an OTP or a CAPTCHA.
 * Sites that refuse automated visitors are left out on purpose.
 */
export interface Site {
  id: string;
  name: string;
  url: string;
  /** Told to the planner so it can pick the right starting page. */
  goodFor: string;
  /** Practical notes the navigator reads before it starts. */
  tips?: string;
}

export const SITES: Site[] = [
  {
    id: "agmarknet",
    name: "Agmarknet",
    url: "https://agmarknet.gov.in/pricearrivalreportlist",
    goodFor: "official daily crop, vegetable and fruit prices at a mandi (market)",
    tips: "Open 'Market-Wise, Commodity-wise Daily Report' or 'Daily Price and Arrival report', choose the state, market and commodity, then submit. If today has no data, use the latest date that does and say which date it is.",
  },
  {
    id: "enam",
    name: "eNAM live mandi prices",
    url: "https://enam.gov.in/dashboard/live_price",
    goodFor: "mandi prices when Agmarknet does not list the market",
    tips: "The price table is often empty because the site's own server fails. If no prices appear, go to agmarknet.",
  },
  {
    id: "etrain",
    name: "etrain.info",
    url: "https://etrain.info/in",
    goodFor: "train timetables, routes, platform numbers and trains between two stations",
    tips: "For a known train number, type it in the Train Route box and press 'Get Route'.",
  },
  {
    id: "trains",
    name: "Indian Railways train enquiry",
    url: "https://enquiry.indianrail.gov.in/mntes/",
    goodFor: "where a train is right now and how late it is",
    tips: "Type the train number in 'Train No./Name' and submit, then pick the start date.",
  },
  {
    id: "weather",
    name: "India Meteorological Department",
    url: "https://mausam.imd.gov.in/",
    goodFor: "weather forecast, rain and cyclone warnings",
  },
  {
    id: "medicine",
    name: "Jan Aushadhi",
    url: "https://janaushadhi.gov.in/",
    goodFor: "low-cost generic medicine prices and Jan Aushadhi stores",
  },
  {
    id: "wikipedia",
    name: "Wikipedia",
    url: "https://en.wikipedia.org/wiki/Main_Page",
    goodFor: "general facts about places, people and things",
  },
];

/** Hosts reached from the sites above that are still public government pages. */
const EXTRA_HOST_SUFFIXES = [".gov.in", ".nic.in", ".wikipedia.org"];

const HOSTS = new Set(SITES.map((site) => new URL(site.url).hostname));

export function isAllowedUrl(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  if (url.port && url.port !== "443") return false;
  const host = url.hostname.toLowerCase();
  return HOSTS.has(host) || EXTRA_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

export function findSite(id: string): Site | undefined {
  return SITES.find((site) => site.id === id);
}
