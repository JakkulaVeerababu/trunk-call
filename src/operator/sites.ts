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
    id: "prices",
    name: "Department of Consumer Affairs",
    url: "https://fcainfoweb.nic.in/",
    goodFor: "today's all-India average price of rice, atta, dals, oils, sugar, milk, eggs, potato, onion, tomato and other everyday food, retail per kg and wholesale per quintal",
    tips: "The prices and their date are already in the page text, so you can usually finish at once. They are all-India averages, so say that in the answer. Quote the item and its number. Never use its log in box.",
  },
  {
    id: "keralaprices",
    name: "VFPCK Kerala market prices",
    url: "https://vfpck.org/market_price.asp",
    goodFor: "vegetable and fruit prices in one market in Kerala, and in Coimbatore and Mettupalayam",
    tips: "Click the market's name under 'Market wise report'. Give the date shown on the page.",
  },
  {
    id: "etrain",
    name: "etrain.info",
    url: "https://etrain.info/in",
    goodFor: "train timetables, routes, platform numbers and trains between two stations",
    tips: "For one train, type its number in the 'Train' box, or only the first word of its name (CHARMINAR, not Charminar Express). Click the suggestion that appears, then press 'Get Route'. A train has a different number in each direction, so check that the route starts or stops where the caller said. If it runs the other way, search the name again and pick the other number.",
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
    url: "https://mausam.imd.gov.in/index_en.php",
    goodFor: "weather now, forecast, rain and cyclone warnings",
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
