/**
 * Websites the operator knows well, so it can start in the right place.
 *
 * It may use any other public website too (see web.ts). Every entry here opens
 * without a login, an OTP or a CAPTCHA. Sites that refuse automated visitors
 * are left out on purpose.
 */
export interface Site {
  id: string;
  name: string;
  url: string;
  /** Told to the planner so it can pick the right starting page. */
  goodFor: string;
  /** Opens the search results straight away, which saves a page. */
  search?: (words: string) => string;
  /** The page about one place, when its address can be worked out. */
  page?: (place: { name: string; district: string; state: string }) => string;
  /** How the site shows things, when that is not written on the page. We wrote it, so the proof check may rely on it. */
  reading?: string;
  /** Practical notes the navigator reads before it starts. */
  tips?: string;
}

/** Our own practice form, so form filling can be shown without troubling a real office. */
export const PRACTICE_URL = `${(process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 8787}`).replace(/\/$/, "")}/practice.html`;

const NOT_A_NAME =
  /\b(villages?|towns?|city|district|dist|state|mandal|tehsil|taluka?|panchayat|weather|forecast|rain|temperature|today|tomorrow|now|pin ?codes?|postal|post office|near|in|at|of|the)\b/gi;

/** "Bitter Gourd" becomes "bitter-gourd", as websites write it in their addresses. */
export const slug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Only the place itself: "Angallu village, Annamayya district" becomes "Angallu". */
export function placeName(words: string): string {
  const parts = words.split(/,| near | in /i).map((part) => part.replace(NOT_A_NAME, " ").replace(/\s+/g, " ").trim());
  return parts.find(Boolean) ?? words.trim();
}

export const SITES: Site[] = [
  {
    id: "prices",
    name: "Department of Consumer Affairs",
    url: "https://fcainfoweb.nic.in/",
    goodFor:
      "today's all-India average price of rice, atta, dals, oils, sugar, milk, eggs, potato, onion, tomato and other everyday food, retail per kg and wholesale per quintal",
    tips: "The prices and their date are already in the page text, so you can usually finish at once. They are all-India averages, so say that in the answer. Quote the item and its number. Never use its log in box.",
  },
  {
    id: "mandis",
    name: "Mandi Bhav India",
    url: "https://mandibhavindia.in/en",
    goodFor:
      "crop, vegetable and fruit prices at one of more than 3,000 mandis (markets) in every state and district, including small towns",
    page: ({ name, district, state }) =>
      `https://mandibhavindia.in/en/mandi/${[state, district, name].map(slug).join("/")}`,
    tips: "Choose the state, then the district, then the mandi, or search the crop. A village has no mandi of its own, so use the nearest mandi in its district and say which one it is. Say the date shown.",
  },
  {
    id: "stateprices",
    name: "Vegetable Market Price",
    url: "https://vegetablemarketprice.com/market/andhrapradesh/today",
    goodFor: "today's usual vegetable prices in one state, when no mandi price is found",
    tips: "The state is part of the address, in small letters without spaces, such as /market/tamilnadu/today or /market/uttarpradesh/today. Use open_url for another state. Say these are usual prices for the state.",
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
    tips: "For one train, type its number in the 'Train' box, or only the first word of its name (CHARMINAR, not Charminar Express). Click the suggestion that appears, then press 'Get Route'. A train has a different number in each direction, and the number does not tell you which. The route page says 'START to END' at the top. If it runs the other way, type the first word of the name in the 'Train' box on that same page and pick the other number. If the caller asks when it leaves a station and that station is its last stop, you have the wrong direction: do not answer, pick the other number, which is usually one higher or lower.",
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
    goodFor: "official heat, cyclone and heavy rain warnings. Not for whether it will rain in one place",
  },
  {
    id: "villageweather",
    name: "Yr, the Norwegian weather service",
    url: "https://www.yr.no/en",
    goodFor: "weather now, rain and forecast for the next days in any village, town or city, however small",
    reading:
      "Each day in the forecast shows 'Precipitation' with an amount only if rain is expected. A day with no 'Precipitation' line has no rain expected.",
    search: (words) => `https://www.yr.no/en/search?q=${encodeURIComponent(placeName(words))}`,
    tips: "To search, open https://www.yr.no/en/search?q=NAME with open_url, using only the place's name. Click the result in the right district and state. If the village is not listed under that name, do not try other spellings: search once for the main town of its district, open that, and say in the answer that the forecast is for that town. Each day in the forecast shows 'Precipitation' with an amount only if rain is expected. A day with no 'Precipitation' line has no rain expected. For a dry day quote that day, its temperature line, and the place.",
  },
  {
    id: "places",
    name: "OpenStreetMap",
    url: "https://www.openstreetmap.org/",
    reading:
      "A page about one place shows its name, then its type, such as amenity:hospital, then its address: road, village or town, sub-district, district and state, and extra tags such as a phone number. A hospital named Government, Civil, District, Taluk, Community or Primary Health Centre is run by the government.",
    goodFor:
      "finding a village and its district, and hospitals, banks, police stations, petrol pumps, schools or bus stands near any place",
    search: (words) => `https://www.openstreetmap.org/search?query=${encodeURIComponent(words)}`,
    tips: "To search, open https://www.openstreetmap.org/search?query=TEXT with open_url, where TEXT is like 'hospital near Madanapalle' or a village name.",
  },
  {
    id: "villages",
    name: "VillageInfo",
    url: "https://villageinfo.in/",
    goodFor:
      "facts about any of 6.6 lakh villages: population, area, panchayat, nearest town, sub-district and district",
    tips: "Go state, then district, then sub-district (mandal, tehsil), then the village.",
  },
  {
    id: "pincodes",
    name: "Postal PIN Code",
    url: "https://www.postalpincode.in/",
    goodFor: "the PIN code and post office of any village, town or area",
    search: (words) => `https://api.postalpincode.in/postoffice/${encodeURIComponent(placeName(words))}`,
    reading:
      "Each entry is one post office. Its name, district, state and Pincode belong together until the next Name. The list keeps older district names, so a district made in recent years, such as Annamayya, is shown under the one it was part of. The same name in the same state is then the same place.",
    tips: "To search, open https://api.postalpincode.in/postoffice/NAME with open_url, using only the place's name. It lists every post office with that name. Choose the one in the caller's district; older district names may be shown. If several fit, ask the caller which district.",
  },
  {
    id: "medicine",
    name: "Jan Aushadhi",
    url: "https://janaushadhi.gov.in/",
    goodFor: "low-cost generic medicine prices and Jan Aushadhi stores",
  },
  {
    id: "practice",
    name: "Practice complaint desk",
    url: PRACTICE_URL,
    goodFor:
      "practising a complaint about a street light, water, road or garbage, only when the caller asks to practise or to use the practice form. No real office gets it",
    tips: "Ask for every field the caller has not told you. After sending, give the reference number and say that it was only practice.",
  },
  {
    id: "hackathon",
    name: "Sarvam AI",
    url: "https://www.sarvam.ai/year-end-hackathon",
    goodFor: "the Sarvam Year-End Hackathon: its dates, tracks, prizes, rules, points and how to send an update",
    tips: "Everything is on this one page, and its FAQ too, so no button is needed. The page names no cash prize: each track has one winner, who gets a mystery reward. Quote the page's own words.",
  },
  {
    id: "wikipedia",
    name: "Wikipedia",
    url: "https://en.wikipedia.org/wiki/Main_Page",
    goodFor: "general facts about places, people and things",
  },
];

/** Not a website: the operator picks the address itself. */
export const ANY_SITE = "web";

const sameSite = (host: string, site: Site) => {
  const own = new URL(site.url).hostname.replace(/^www\./, "");
  return host === own || host.endsWith(`.${own}`);
};

export function findSite(id: string): Site | undefined {
  return SITES.find((site) => site.id === id);
}

/** Which website a page belongs to, and whether a government runs it. Null when we cannot tell from the address. */
export function sourceOf(raw: string): { name: string; listed: boolean; official: boolean | null; reading?: string } {
  let host = "";
  try {
    host = new URL(raw).hostname.toLowerCase();
  } catch {
    // An empty page has no source.
  }
  const site = SITES.find((candidate) => sameSite(host, candidate));
  return {
    name: site?.name ?? host.replace(/^www\./, ""),
    listed: Boolean(site),
    official: /\.(gov|nic)\.in$/.test(host) || (site || !host ? false : null),
    ...(site?.reading ? { reading: site.reading } : {}),
  };
}
