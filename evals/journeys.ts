/** Offline only. Exercise the full combination of markets, crops, times and
 * consent decisions using the real parser and in-memory scheduler. */
import assert from "node:assert/strict";
import { FarmCallback } from "../src/farm-callback.ts";
import { Keeper } from "../src/watch.ts";
import { inIndia } from "../src/when.ts";

const now = inIndia("2026-12-28", "09:15")!;
const cities = [
  ["Madanapalle", "మదనపల్లె", "मदनपल्ली"],
  ["Mulakalacheruvu", "ములకలచెరువు", "मुलकलचेरुवु"],
  ["Chittoor", "చిత్తూరు", "चित्तूर"],
  ["Tirupati", "తిరుపతి", "तिरुपति"],
  ["Gondal", "గోండల్", "गोंडल"],
] as const;
const items = [
  ["Tomato", "టమాటా", "टमाटर"],
  ["Onion", "ఉల్లి", "प्याज"],
  ["Potato", "బంగాళాదుంప", "आलू"],
  ["Brinjal", "వంకాయ", "बैंगन"],
] as const;
const langs = ["en", "te", "hi"] as const;
const count = { confirmed: 0, declined: 0, ambiguous: 0, expired: 0, corrected: 0, unrelated: 0 };
for (const i of [0, 1, 2] as const) {
  const lang = langs[i],
    yes = ["yes please", "అవునండి", "जी हाँ"][i]!;
  const stop = ["no", "వద్దు", "नहीं"][i]!;
  for (const city of cities)
    for (const item of items)
      for (let h = 6; h <= 11; h++) {
        const question = [
          "If it does not rain tomorrow call me at " + h + " AM with the " + item[i] + " price in " + city[i],
          "రేపు " + city[i] + "లో వర్షం లేకపోతే ఉదయం " + h + " గంటలకు ఫోన్ చేసి " + item[i] + " ధర చెప్పు",
          "कल " + city[i] + " में बारिश न हो तो सुबह " + h + " बजे " + item[i] + " का भाव बताने के लिए फोन करो",
        ][i];
        for (const mode of ["confirmed", "declined", "ambiguous", "expired", "corrected", "unrelated"] as const) {
          const farm = new FarmCallback();
          const owner = { kind: "phone" as const, id: "offline" };
          const queue = new Keeper({
            file: null,
            now: () => now,
            afford: () => false,
            ring: async () => assert.fail("No dials"),
          });
          await queue.loaded;
          const send = (s: string, time = now) => farm.reply(s, lang, queue, owner, time);
          const correction = city === cities[0] ? cities[1] : cities[0];
          const plan = await send(question!);
          assert.ok(plan?.text.includes(city[i]) && plan.text.includes(String(h)), question);
          assert.equal(queue.of(owner).length, 0);
          if (mode === "declined") await send(stop);
          if (mode === "ambiguous") await send(yes + "?");
          if (mode === "unrelated") await send("What is my local time?");
          if (mode === "corrected") await send(correction[i]);
          await send(yes, mode === "expired" ? now + 91000 : now);
          const rows = queue.of(owner);
          if (mode === "confirmed" || mode === "corrected") {
            assert.equal(rows.length, 1);
            assert.deepEqual(rows[0]?.farm, {
              mode: "dry",
              town: mode === "corrected" ? correction[0] : city[0],
              item: item[0],
              at: inIndia("2026-12-29", h + ":00"),
            });
            await send(yes);
            assert.equal(queue.of(owner).length, 1);
          } else assert.equal(rows.length, 0, mode);
          count[mode]++;
        }
      }
}
console.log(
  Object.values(count).reduce((a, b) => a + b, 0),
  "offline multi-turn scheduling journeys passed",
  count,
);
