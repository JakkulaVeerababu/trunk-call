/** Can we find small places in every state and union territory? Uses no Sarvam credits. Run: npm run eval:places */
import { closeSharedBrowser } from "../src/operator/browser.ts";
import { placesNamed } from "../src/operator/placenames.ts";
import { findSite } from "../src/operator/sites.ts";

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
const get = async (url: string) => (await fetch(url, { signal: AbortSignal.timeout(15_000) })).text();
const weather = findSite("villageweather")!.search!;
const missing: string[] = [];
let pins = 0;
let forecasts = 0;
const queue = [...PLACES];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [state, place] = next;
      const [post, sky] = await Promise.all([
        placesNamed(place, state).then((places) => places.length > 0),
        get(weather(place)).then(
          (text) => /\(India\)/.test(text),
          () => false,
        ),
      ]);
      pins += Number(post);
      forecasts += Number(sky);
      if (!post || !sky)
        missing.push(`${place}, ${state}:${post ? "" : " not in the post office list"}${sky ? "" : " no weather"}`);
    }
  }),
);
await closeSharedBrowser();
console.log(
  `Post office and PIN code found for ${pins} of ${PLACES.length}, weather for ${forecasts} of ${PLACES.length}`,
);
if (missing.length) console.log(missing.join("\n"));
