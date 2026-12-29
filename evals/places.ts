/** Can we find small places in every state and union territory? Uses no Sarvam credits. Run: npm run eval:places */
import { closeSharedBrowser, OperatorBrowser } from "../src/operator/browser.ts";
import { forecastAnswer, forecastPage } from "../src/operator/forecast.ts";
import { placesNamed, sameState } from "../src/operator/placenames.ts";

const PLACES: [state: string, place: string][] = [
  ["Andhra Pradesh", "Angallu"],
  ["Arunachal Pradesh", "Bomdila"],
  ["Assam", "Majuli"],
  ["Bihar", "Jhanjharpur"],
  ["Chhattisgarh", "Dongargarh"],
  ["Goa", "Canacona"],
  ["Gujarat", "Dhrol"],
  ["Haryana", "Loharu"],
  ["Himachal Pradesh", "Kaza"],
  ["Jharkhand", "Torpa"],
  ["Karnataka", "Mulbagal"],
  ["Kerala", "Nedumkandam"],
  ["Madhya Pradesh", "Sailana"],
  ["Maharashtra", "Akkalkuwa"],
  ["Manipur", "Moreh"],
  ["Meghalaya", "Mawsynram"],
  ["Mizoram", "Serchhip"],
  ["Nagaland", "Phek"],
  ["Odisha", "Bhawanipatna"],
  ["Punjab", "Zira"],
  ["Rajasthan", "Pokaran"],
  ["Sikkim", "Lachung"],
  ["Tamil Nadu", "Kalugumalai"],
  ["Telangana", "Jogipet"],
  ["Tripura", "Kamalpur"],
  ["Uttar Pradesh", "Mahmudabad"],
  ["Uttarakhand", "Munsiari"],
  ["West Bengal", "Karimpur"],
  ["Andaman and Nicobar", "Diglipur"],
  ["Chandigarh", "Manimajra"],
  ["Daman and Diu", "Vanakbara"],
  ["Delhi", "Narela"],
  ["Jammu and Kashmir", "Gurez"],
  ["Ladakh", "Nubra"],
  ["Lakshadweep", "Minicoy"],
  ["Puducherry", "Bahour"],
];
/** Opening a search page for a namesake in another state is not a verified forecast. */
async function check(state: string, name: string) {
  const offices = (await placesNamed(name, state)).filter((office) => sameState(office.state, state));
  const post = offices.some((office) => office.pincode && /^[1-9]\d{5}$/.test(office.pincode));
  const place = offices.length === 1 ? offices[0]! : { name, district: "", state };
  const page = await forecastPage(place, undefined, () => OperatorBrowser.open(undefined, true));
  if (!page) return { post, sky: false };
  try {
    const { url, text } = await page.browser.visibleDocument();
    const row = forecastAnswer("rain tomorrow", text, new Date(), page.village);
    const sky = url === page.url && !!row && !!row.quotes.at(-1)?.startsWith("Precipitation ");
    return { post, sky };
  } finally {
    await page.browser.close();
  }
}
const missing: string[] = [];
let pins = 0;
let forecasts = 0;
const queue = [...PLACES];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [state, place] = next;
      const { post, sky } = await check(state, place);
      pins += Number(post);
      forecasts += Number(sky);
      if (!post || !sky)
        missing.push(
          `${place}, ${state}:${post ? "" : " no exact post office with a PIN in this state"}${sky ? "" : " no verified daily forecast"}`,
        );
    }
  }),
);
await closeSharedBrowser();
console.log(
  `Post office and PIN code found for ${pins} of ${PLACES.length}, weather for ${forecasts} of ${PLACES.length}`,
);
if (missing.length) console.log(missing.join("\n"));
