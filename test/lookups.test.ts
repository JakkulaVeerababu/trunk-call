import assert from "node:assert/strict";
import { test } from "node:test";
import { LANGUAGES, languageById } from "../src/config.ts";
import { answerDeps, answerTask, prepare } from "../src/operator/answer.ts";
import {
  hospitalAnswer,
  hospitalPage,
  islandDirectory,
  isPublic,
  placeOnMap,
  townCalled,
} from "../src/operator/hospitals.ts";
import { closestPlace, placesNamed, withoutSilentA } from "../src/operator/placenames.ts";
import { Routes } from "../src/operator/routes.ts";
import { asksWhereNow, isStation, timetablePage } from "../src/operator/trains.ts";
import { placeQuestion } from "../src/place-question.ts";

/** A small stand-in for the train website: suggestions, and stops in order. */
const TRAINS: Record<string, [string, string[]]> = {
  "12123": ["DECCAN QUEEN", ["C SHIVAJI TERM MUMBAI", "DADAR", "LONAVALA", "PUNE JN"]],
  "12124": ["DECCAN QUEEN", ["PUNE JN", "LONAVALA", "DADAR", "C SHIVAJI TERM MUMBAI"]],
  "12901": ["GUJARAT MAIL", ["DADAR", "SURAT", "AHMEDABAD JN"]],
  "12902": ["GUJARAT MAIL", ["AHMEDABAD JN", "SURAT", "DADAR"]],
  "22953": ["GUJARAT EXPRESS", ["MUMBAI CENTRAL", "SURAT", "AHMEDABAD JN"]],
  "22954": ["GUJARAT EXPRESS", ["AHMEDABAD JN", "SURAT", "MUMBAI CENTRAL"]],
  "11019": ["KONARK EXPRESS", ["C SHIVAJI TERM MUMBAI", "BHUBANESWAR", "BHUBANESHWAR NEW"]],
  "11020": ["KONARK EXPRESS", ["BHUBANESHWAR NEW", "BHUBANESWAR", "C SHIVAJI TERM MUMBAI"]],
  "12533": ["PUSHPAK EXPRESS", ["GOMATI NAGAR", "KANPUR CENTRAL", "C SHIVAJI TERM MUMBAI"]],
  "12534": ["PUSHPAK EXPRESS", ["C SHIVAJI TERM MUMBAI", "KANPUR CENTRAL", "GOMATI NAGAR"]],
  "16591": ["HAMPI EXPRESS", ["HUBBALLI JN", "MYSORE JN"]],
  "16592": ["HAMPI EXP", ["MYSORE JN", "HUBBALLI JN"]],
  "12343": ["DARJEELING MAIL", ["SEALDAH", "HALDIBARI"]],
  "12344": ["DARJEELING MAIL", ["HALDIBARI", "SEALDAH"]],
};
const get = async (url: string) => {
  const term = new URL(url).searchParams.get("term");
  if (term)
    return JSON.stringify(
      Object.entries(TRAINS)
        .filter(([number, [name]]) => name.includes(term) || number === term)
        .map(([number, [name]]) => ({ number, name })),
    );
  const stops = TRAINS[/-(\d{5})\//.exec(url)![1]!]![1];
  return `<select size="1" name="src">${stops.map((stop) => `<option value="X" >${stop}</option>`).join("")}</select>`;
};
const number = async (train: string, from: string, to = "") =>
  /\((\d{5})\)/.exec((await timetablePage({ train, from, to }, get))?.note ?? "")?.[1] ?? null;

test("a train is opened in the direction the caller travels", async () => {
  assert.equal(await number("Deccan Queen", "Pune"), "12124");
  assert.equal(await number("Deccan Queen", "Mumbai"), "12123");
  assert.equal(await number("Deccan Queen", "", "Pune"), "12123");
  assert.equal(await number("Konark Express", "Bhubaneswar"), "11020", "not the one that ends there");
});
test("names that sound alike do not mix trains up", async () => {
  assert.equal(await number("Gujarat Mail", "Ahmedabad"), "12902");
  assert.equal(await number("Gujarat Express", "Ahmedabad"), "22954");
  assert.equal(await number("Darjeeling Main", "Sealdah"), "12343");
  assert.equal(await number("Rajdhani Express", "Delhi"), null);
  assert.equal(await number("Deccan Queen", "Chennai"), null, "it does not go there");
});
test("cities are found under old names and by their other stations", async () => {
  assert.equal(await number("Hampi Express", "Mysuru"), "16592");
  const page = await timetablePage({ train: "Pushpak Express", from: "Lucknow", to: "" }, get);
  assert.match(page!.note, /\(12533\).*It uses GOMATI NAGAR there/);
  assert.ok(isStation("TRIVANDRUM CNTL", "Thiruvananthapuram") && !isStation("PUNE JN", "Nagpur"));
});
test("when it stops there both ways, the caller is asked", async () => {
  const page = await timetablePage({ train: "Gujarat Mail", from: "Surat", to: "" }, get);
  assert.match(page!.note, /ask_caller to ask which way/);
});
test("a usual time never starts from the live page, and a live question does", async () => {
  assert.ok(
    asksWhereNow("Where is the Pushpak Express right now?") &&
      !asksWhereNow("What time does the Pushpak Express leave Lucknow?"),
  );
  const deps = answerDeps({
    findTimetable: (wanted) => timetablePage(wanted, get),
    findPages: async () => [],
    routes: new Routes(null),
  });
  const train = { train: "Pushpak Express", from: "Lucknow", to: "" };
  assert.match(
    (await prepare({ goal: "What time does the Pushpak Express leave Lucknow?", siteId: "trains", train }, deps))
      .start!,
    /12533/,
  );
  assert.equal(
    (await prepare({ goal: "Where is the Pushpak Express right now?", siteId: "trains", train }, deps)).siteId,
    "trains",
  );
});

const spot = (name: string, lat: number, extratags: Record<string, string> = {}, id = 1) => ({
  osm_type: "node",
  osm_id: id,
  lat: String(lat),
  lon: "76.2",
  name,
  display_name: name,
  type: "hospital",
  extratags,
});
const samana = { name: "Samana", district: "Patiala", state: "Punjab" };

test("hospital addresses are bound to the selected map object, town, state and district", () => {
  const url = "https://nominatim.openstreetmap.org/ui/details.html?osmtype=N&osmid=7153345555";
  const page = [
    "Civil Hospital Samana (name)",
    "Type\tamenity:hospital",
    "OSM\tnode 7153345555",
    "Address Tags",
    "Waraichan Road (full)",
    "Punjab (state)",
    "Patiala (district)",
    "Samana (subdistrict)",
    "Extra Tags",
    "Civil Hospital (description)",
    "Address",
    "Haryana\tboundary:administrative",
  ].join("\n");
  const place = { name: "Samana", district: "Patiala", state: "Punjab" };
  const read = (text: string, goal = "Government hospital near Samana", source = url) =>
    hospitalAnswer(text, place, goal, source);
  const result = read(page)!;
  assert.match(result.answer, /Civil Hospital Samana at Waraichan Road, Samana, Patiala district, Punjab/);
  const tahsil = { ...place, name: "Samana Tahsil" };
  assert.deepEqual(hospitalAnswer(page, tahsil, "Find a government hospital near Samana", url), result);
  assert.equal(
    hospitalAnswer(
      page.replace("Samana (subdistrict)", "Rajpura (subdistrict)"),
      tahsil,
      "Government hospital near Samana",
      url,
    ),
    null,
  );
  assert.ok(result.quotes.every((quote) => page.replaceAll("\t", " ").includes(quote)));
  const townOnly =
    page.replace("Waraichan Road (full)", "Samana (full)") +
    "\nCivil Hospital Samana amenity:hospital node 7153345555 30 0 details\nState Highway 10 highway:primary way 124857090 27 0 details";
  assert.match(read(townOnly)!.answer, /State Highway 10, Samana/);
  assert.equal(read(townOnly.replace("27 0 details", "27 ~0.05 details")), null);
  assert.equal(read(townOnly.replace("node 7153345555 30", "node 7153345556 30")), null);
  for (const damaged of [
    page.replace("Civil", "Private"),
    page.replace("Punjab", "Haryana"),
    page.replace("Samana (subdistrict)", "Elsewhere (subdistrict)"),
    page.replace("Patiala", "Another"),
    page.replace("7153345555", "7153345556"),
    page.replace("amenity:hospital", "amenity:clinic"),
    page.replace("Civil Hospital Samana (name)", "Samana Hospital (name)"),
    page.replace("Waraichan Road (full)", "Unverified Road"),
  ])
    assert.equal(read(damaged), null);
  assert.equal(read(page, "Emergency number at hospital near Samana"), null);
  assert.match(
    read(page, "Where is the nearest hospital to Samana?")!.answer,
    /can't verify whether it is the nearest/,
  );
  assert.equal(read(page, "What is the phone number of the nearest hospital to Samana?"), null);
  assert.equal(read(page, undefined, url.replace("openstreetmap.org", "example.org")), null);
});

test("an island health directory entry requires the right section and one complete row", async () => {
  const place = { name: "Diglipur", district: "North And Middle Andaman", state: "Andaman and Nicobar" };
  const goal = "Where is the government hospital near Diglipur?";
  const url = "https://dhs.andamannicobar.gov.in/HealthInstitute";
  const ready = await prepare(
    { siteId: "places", goal, search: place.name },
    answerDeps({
      findPlaces: async () => [place],
      findTown: async () => null,
      findHospital: async () => null,
      findPages: async () => assert.fail("Should open the directory directly"),
    }),
  );
  assert.equal(ready.start, url);
  const line = "Diglipur\n\n\t\n\nCHC\n\n\t\n\nDiglipur\n\n\t\n\nHWC Khudirampur";
  const header = ["Tehsil", "Institute Type", "Institute Name", "Sub-Center"].join("\n\n\t\n\n");
  const section = "District: N&M Andaman\n\n" + header + "\n\n\n\n\n" + line;
  const read = (text: string, source = url) => ready.read!(text, source);
  const hit = read(section)!;
  assert.match(hit.answer, /Community Health Centre in Diglipur/);
  assert.ok(hit.quotes.includes("Diglipur CHC Diglipur"));
  assert.equal(read(section, "https://example.org/HealthInstitute"), null);
  for (const bad of [
    section.replace("N&M", "South"),
    section.replace("Type", "Phone"),
    section.replace("CHC", "PHC"),
    section.replace("Diglipur", "Other"),
    section.replace("CHC", "CHC\n\n\n"),
    section + "\n\n\n" + line,
    section + "\n\n\n" + section,
  ])
    assert.equal(read(bad), null);
  for (const request of ["nearest", "phone number", "emergency", "opening hours", "street address"])
    assert.equal(islandDirectory(place, goal + " " + request), null);
  assert.equal(islandDirectory({ ...place, state: "Odisha" }, goal), null);
});

test("only hospitals that are clearly public count as government hospitals", () => {
  const yes = [
    "Civil Hospital Samana",
    "Govt. Hospital, Gunupur",
    "DH Rayagada",
    "Goverment Hospital",
    "Community Health Centre Diglipur",
  ];
  const no = [
    "Prime Multispeciality Hospital",
    "Govt Ayurvedic Medical Hospital",
    "Government Homeo Dispensary",
    "District Veterinary Hospital",
    "Saveetha Rural Health Centre",
  ];
  for (const name of yes) assert.ok(isPublic({ name }), name);
  for (const name of no) assert.ok(!isPublic({ name }), name);
  assert.ok(isPublic({ name: "Mother and Child Hospital", extratags: { "operator:type": "government" } }));
});
test("the town's own government hospital is opened, not the closest private one", async () => {
  const map = async () => [
    spot("Tiwari Hospital", 30.15),
    spot("PHC", 30.16, {}, 2),
    spot("Civil Hospital Samana", 30.17, {}, 3),
    spot("Government Hospital", 31.2, {}, 4),
  ];
  assert.match((await hospitalPage(samana, "government hospital near Samana", map))!.url, /osmid=3$/);
});
test("the postal directory's Samana(P) and Samana S.O are the same town on the map", async () => {
  const asked: string[] = [];
  const map = async (query: { q: string }) => {
    asked.push(query.q);
    return [spot("Civil Hospital Samana", 30.17, {}, 3)];
  };
  for (const [name, district] of [
    ["Samana(P)", "C"],
    ["Samana S.O", "D"],
  ] as const)
    assert.match(
      (await hospitalPage({ ...samana, name, district }, "government hospital", map as never))!.url,
      /osmid=3$/,
      name,
    );
  assert.ok(asked.length > 0 && asked.every((query) => !/\(P\)|S\.O/.test(query)), asked.join(" | "));
});
test("without a clear government hospital it says so, or finds nothing", async () => {
  const goal = "government hospital near Samana";
  assert.match(
    (await hospitalPage({ ...samana, district: "A" }, goal, async () => [spot("Samana Hospital", 30.15)]))!.note,
    /does not say whether the government runs it/,
  );
  assert.equal(
    await hospitalPage({ ...samana, district: "B" }, goal, async () => [spot("Tiwari Hospital", 30.15)]),
    null,
  );
});
test("a town is found by its local name, and the bigger place wins", async () => {
  const map = async () => [
    { ...spot("Senji", 13), importance: 0.15, address: { state_district: "Thiruvallur", state: "Tamil Nadu" } },
    { ...spot("Gingee", 12), importance: 0.37, address: { state_district: "Viluppuram", state: "Tamil Nadu" } },
  ];
  assert.deepEqual(await townCalled("செஞ்சி", "Tamil Nadu", map), {
    name: "Gingee",
    district: "Viluppuram",
    state: "Tamil Nadu",
  });
  assert.equal(await townCalled("Senji", "Tamil Nadu", map), null, "English letters go to the post office list");
  assert.equal(await townCalled("செஞ்சி", "Kerala", map), null, "another state");
});

test("a village that no list knows is answered under the closest name, and says so", async () => {
  const close = { name: "Akkalkuwa", district: "Nandurbar", state: "Maharashtra" };
  const deps = {
    ...answerDeps({ routes: new Routes(null) }),
    findPlaces: async () => [],
    findClosest: async () => close,
    findForecast: async () => null,
  };
  const ready = await prepare(
    {
      goal: "Will it rain tomorrow in Akkalkavu?",
      siteId: "villageweather",
      search: "Akkalkavu",
      state: "Kerala",
      home: ["Maharashtra"],
    },
    deps,
  );
  assert.equal(ready.search, "Akkalkuwa");
  assert.equal(ready.state, "Maharashtra");
  assert.match(ready.goal, /No place is called Akkalkavu.*Akkalkuwa in Nandurbar district/);
  assert.equal(ready.assumed, "Akkalkuwa in Nandurbar district");
});
test("a state that the model only guessed never gives the price", async () => {
  const opened: string[] = [];
  const deps = {
    ...answerDeps({ routes: new Routes(null) }),
    findPlaces: async () => [],
    findClosest: async () => null,
    findPrice: async (place: { state: string }) => {
      opened.push(place.state);
      return null;
    },
  };
  const ask = (search: string, state: string, words = "") =>
    prepare(
      {
        goal: `What is the price of brinjal in ${search}?`,
        siteId: "prices",
        item: "Brinjal",
        search,
        state,
        words,
        home: ["Andhra Pradesh", "Telangana"],
      },
      deps,
    );
  const unknown = await ask("Zommira", "Odisha");
  assert.deepEqual(opened, []);
  assert.match(unknown.goal, /Ask the caller for the district/);
  assert.equal(unknown.state, "");
  // The caller's own states, a state they named and a well-known city still count.
  await ask("Zommira", "Telangana");
  await ask("Zommira", "Odisha", "brinjal in Zommira in Odisha");
  await ask("Mumbai", "Maharashtra");
  await ask("Ooty", "Tamil Nadu");
  await ask("Zommira", "Odisha", "brinjal in Zommira in Orissa");
  await ask("Zommira", "Uttar Pradesh", "brinjal in Zommira, UP");
  assert.deepEqual(opened, ["Telangana", "Odisha", "Maharashtra", "Tamil Nadu", "Odisha", "Uttar Pradesh"]);
});
test("ask which district only when it changes the answer", async () => {
  const at = (district: string) => ({ name: "Kothapalli", district, state: "Andhra Pradesh" });
  const ask = async (goal: string, url: string) =>
    (
      await prepare(
        { goal, siteId: "prices", item: "Brinjal", search: "Kothapalli", home: ["Andhra Pradesh"] },
        {
          ...answerDeps({ routes: new Routes(null) }),
          findPlaces: async () => [at("Kurnool"), at("Krishna")],
          findPrice: async () => ({ url, note: "" }),
        },
      )
    ).clarify;
  const market = "https://mandibhavindia.in/en/mandi/andhra-pradesh/kurnool/kurnool";
  assert.match((await ask("Price of brinjal in Kothapalli", market))!, /Which district.*Kurnool or Krishna/);
  assert.equal(await ask("Price of brinjal in Kothapalli, Kurnool district", market), undefined);
  const state = "https://vegetablemarketprice.com/market/andhrapradesh/today";
  assert.equal(await ask("Price of brinjal in Kothapalli", state), undefined);
});
test("a spelling that only exists in another state does not win over the place at home", async () => {
  const at = (name: string, district: string, state: string) => ({ name, district, state });
  const lists: Record<string, object[]> = {
    kalana: [at("Kalana", "Ahmedabad", "Gujarat")],
    kalna: [at("Kalna", "Mirzapur", "Uttar Pradesh"), at("Kalna", "Bardhaman", "West Bengal")],
  };
  const ask = async (home: string[], state: string) => {
    const ready = await prepare(
      {
        goal: "Brinjal price in Kalna",
        siteId: "prices",
        item: "Brinjal",
        search: "Kalna",
        local: "কালনা",
        state,
        home,
      },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: (async (name: string) => lists[name.toLowerCase()] ?? []) as never,
        findPrice: async () => null,
      },
    );
    return ready.clarify ?? ready.places?.[0]?.state;
  };
  // Two states have a Kalna, so the caller chooses between them. Kalana is not offered.
  assert.match((await ask([], "West Bengal"))!, /Which state is Kalna in, Uttar Pradesh or West Bengal/);
  assert.equal(await ask(["West Bengal"], ""), "West Bengal", "a Bengali caller is not asked which state");
  assert.equal(await ask(["Gujarat"], ""), "Gujarat", "at home there is a Kalana");
  assert.equal(await ask(["Kerala"], ""), "Gujarat", "nothing speaks for either of them");
  const explicit = await prepare(
    {
      goal: "Brinjal price in Kalna, West Bengal",
      words: "Price of brinjal in Kalna in West Bengal",
      siteId: "prices",
      item: "Brinjal",
      search: "Kalna",
      local: "কালনা",
      state: "West Bengal",
      home: ["Gujarat"],
    },
    {
      ...answerDeps({ routes: new Routes(null) }),
      findPlaces: (async (name: string) => lists[name.toLowerCase()] ?? []) as never,
      findPrice: async () => null,
    },
  );
  assert.equal(explicit.clarify, undefined);
  assert.equal(explicit.places?.[0]?.state, "West Bengal", "the named state overrides the caller's home language");
  // Jeypore was opened as Jaipur, because that district sounds the same.
  const jeypore = await prepare(
    {
      goal: "Brinjal price in Jeypore, Koraput district",
      siteId: "prices",
      item: "Brinjal",
      search: "Jeypore",
      local: "ଜୟପୁର",
      state: "Odisha",
      home: ["Odisha"],
    },
    {
      ...answerDeps({ routes: new Routes(null) }),
      findPlaces: (async (name: string) =>
        name.toLowerCase() === "jeypore"
          ? [at("Jeypore(K)", "Koraput", "Odisha")]
          : [at("Jaipur", "Jaipur", "Rajasthan")]) as never,
      findClosest: async () => assert.fail("the two spellings are one name"),
      findPrice: async () => null,
    },
  );
  assert.equal(jeypore.places?.[0]?.state, "Odisha");
});
test("a district town is taken at once, and its name works as an answer too", async () => {
  const at = (district: string, state: string) => ({ name: "Sitapur", district, state });
  const list = [at("Rewa", "Madhya Pradesh"), at("Supaul", "Bihar"), at("Sitapur", "Uttar Pradesh")];
  const home = ["Uttar Pradesh", "Bihar", "Madhya Pradesh"];
  const ask = async (words: string, over: object = {}) => {
    const goals: string[] = [];
    const ready = await prepare(
      {
        goal: "Brinjal price in Sitapur mandi",
        words,
        siteId: "mandis",
        item: "Brinjal",
        search: "Sitapur",
        home,
        ...over,
      },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async () => list,
        findPrice: async (_place, _item, _open, _now, goal) => {
          goals.push(goal!);
          return null;
        },
      },
    );
    return { place: ready.places?.[0], clarify: ready.clarify, goal: goals[0] };
  };
  const plain = await ask("sitapur men baingan ka ret");
  assert.deepEqual([plain.place?.district, plain.clarify], ["Sitapur", undefined]);
  // The planner wrote "mandi". The caller did not, so the usual price of the state may answer too.
  assert.match(plain.goal!, /^Brinjal price in Sitapur The caller means Sitapur in Uttar Pradesh, so name the state/);
  assert.match((await ask("sitapur mandi men baingan ka ret")).goal!, /Sitapur mandi/);
  assert.equal((await ask("sitapur, rewa jila")).place?.district, "Rewa");
  assert.match((await ask("sitapur", { home: ["Kerala"] })).clarify!, /Which state is Sitapur in/);
  assert.equal((await ask("Sitapur district, Uttar Pradesh", { home: [] })).place?.district, "Sitapur");
});
test("the Pokhran transcript resolves to Pokaran without treating a guessed state as the caller's words", async () => {
  const postal = { name: "Pokharan", district: "Thane", state: "Maharashtra" };
  const heard = "What's the onion rate in Pokhran?";
  const check = async (words: string, state?: string, places = [postal], home: string[] = [], search = "Pokhran") => {
    const opened: string[] = [];
    const ready = await prepare(
      { goal: "Onion price in " + search, words, siteId: "prices", search, item: "Onion", home, state },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async () => places,
        findClosest: async () => null,
        findPrice: async (place) => {
          opened.push(place.state);
          return null;
        },
      },
    );
    return { opened, ready };
  };
  for (const state of [undefined, "Rajasthan", "Maharashtra"]) {
    const { opened, ready } = await check(heard, state);
    assert.deepEqual(opened, ["Rajasthan"]);
    assert.equal(ready.search, "Pokaran");
  }
  assert.deepEqual((await check(heard, undefined, [])).opened, ["Rajasthan"]);
  assert.deepEqual((await check("Pokhran in Maharashtra", "Rajasthan", [])).opened, ["Maharashtra"]);
  for (const words of ["Pokhran Maharashtra", "Pokhran, Thane district", "pokhran thane district", "Pokhran in Thane"])
    assert.deepEqual((await check(words, "Rajasthan")).opened, ["Maharashtra"], words);
  assert.deepEqual((await check("Pokhran in Rajasthan", undefined, [postal], ["Maharashtra"])).opened, ["Rajasthan"]);
  const shared = await check(
    "onion price in Kota",
    "Rajasthan",
    [
      { name: "Kota", district: "Nellore", state: "Andhra Pradesh" },
      { name: "Kota", district: "Bilaspur", state: "Chhattisgarh" },
    ],
    [],
    "Kota",
  );
  assert.deepEqual(shared.opened, []);
  assert.match(shared.ready.clarify!, /Which state/);
});
test("a silent post office list never turns a village into a town of another district", async () => {
  const at = (district: string, lat: number, importance: number) => ({
    ...spot("Rampur", lat),
    importance,
    address: { state_district: district, state: "Uttar Pradesh" },
  });
  const map = async () => [at("Rampur", 28, 0.5), at("Varanasi", 25, 0.1)];
  const find = async (goal: string) =>
    (await placeOnMap(["Rampur"], ["Uttar Pradesh"], map, undefined, goal))?.district ?? null;
  assert.equal(await find("Will it rain tomorrow in Rampur, Varanasi district?"), "Varanasi");
  assert.equal(await find("Will it rain tomorrow in Rampur?"), "Rampur");
  assert.equal(await find("Will it rain tomorrow in Rampur, Rampur district?"), "Rampur");
  assert.equal(await find("Will it rain tomorrow in Rampur, Sitapur district?"), null);
  // Its district got a new name, and there is only one such village.
  const dommeru = async () => [
    { ...spot("Dommeru", 17), importance: 0.1, address: { state_district: "East Godavari", state: "Andhra Pradesh" } },
  ];
  assert.equal(
    (await placeOnMap(["Dommeru"], ["Andhra Pradesh"], dommeru, undefined, "Rain in Dommeru, West Godavari district"))
      ?.district,
    "East Godavari",
  );
});
test("when villages share a name, the first one's forecast is not read without asking", async () => {
  const gudur = (district: string) => ({ name: "Gudur", district, state: "Andhra Pradesh" });
  const opened: string[] = [];
  const deps = {
    ...answerDeps({ routes: new Routes(null) }),
    findPlaces: async () => [gudur("Nellore"), gudur("Kurnool"), gudur("Krishna")],
    findForecast: async (place: { district: string }) => {
      opened.push(place.district);
      return null;
    },
  };
  const ask = (goal: string) =>
    prepare({ goal, siteId: "villageweather", search: "Gudur", state: "Andhra Pradesh" }, deps);
  await ask("Will it rain tomorrow in Gudur?");
  assert.deepEqual(opened, []);
  await ask("Will it rain tomorrow in Gudur, Nellore district?");
  assert.deepEqual(opened, ["Nellore"]);
});
test("a vowel that Hindi writes and nobody says does not hide the town", async () => {
  const asked: string[][] = [];
  const office = async (names: string[]) => {
    asked.push(names);
    return names.includes("mahmudabad") ? [{ name: "Mahmudabad", district: "Sitapur", state: "Uttar Pradesh" }] : [];
  };
  assert.equal((await placesNamed("mahamudabad", "", office))[0]?.district, "Sitapur");
  assert.equal(asked.length, 2, "the silent vowel is only tried when the name as written is unknown");
  assert.deepEqual(withoutSilentA("Dommeru"), []);
});
test("a district named in the reply is found even if the first list was full", async () => {
  const at = (district: string) => ({ name: "Kothapalli", district, state: "Andhra Pradesh" });
  const opened: string[] = [];
  const stop = new AbortController();
  const lookup = answerTask(
    { goal: "Rain in Kothapalli tomorrow", siteId: "villageweather", search: "Kothapalli", home: ["Andhra Pradesh"] },
    { signal: stop.signal, ask: async () => "Kurnool district", emit: () => {}, confirm: async () => false },
    {
      routes: new Routes(null),
      findPlaces: async (_name, words) =>
        /Kurnool/.test(words) ? [at("Kurnool"), at("Krishna")] : [at("Krishna"), at("Guntur")],
      findForecast: async (place) => {
        opened.push(place.district);
        stop.abort();
        return null;
      },
    },
  );
  await assert.rejects(lookup, { name: "AbortError" });
  assert.deepEqual(opened, ["Kurnool"]);
});
test("the district the caller said decides, even when its place is written differently", async () => {
  const opened: object[] = [];
  const ready = await prepare(
    {
      goal: "Price of brinjal in Jaipur",
      words: "jayapurare baigana dara kete? = What is the price of brinjal in Jeypore? Koraput district.",
      siteId: "prices",
      item: "Brinjal",
      search: "Jaipur",
      state: "Odisha",
      home: ["Odisha"],
    },
    {
      ...answerDeps({ routes: new Routes(null) }),
      findPlaces: async () =>
        ["Balasore", "Cuttack"].map((district) => ({ name: "Jaipur", district, state: "Odisha" })),
      findPrice: async (place) => {
        opened.push(place);
        return null;
      },
    },
  );
  assert.equal(ready.clarify, undefined);
  assert.deepEqual(opened, [{ name: "Jaipur", district: "Koraput", state: "Odisha" }]);
});
test("the question for the district is asked in the caller's language, with their word for the village", () => {
  const ask = (id: string, question: string, local = "") => placeQuestion(question, languageById(id), local);
  assert.equal(
    ask("te", "Which district is Kotapalli in, Kurnool or Krishna?", "కొత్తపల్లి"),
    "కొత్తపల్లి ఏ జిల్లాలో ఉంది? Kurnool లేదా Krishna?",
  );
  assert.equal(ask("hi", "Which state is Rampur in?", "रामपुर"), "रामपुर किस राज्य में है?");
  assert.equal(ask("hi", "Which state is Rampur in?", "मुंबई"), "Rampur किस राज्य में है?", "another name is not used");
  assert.equal(ask("en", "Which state is Rampur in?"), undefined);
  assert.equal(ask("te", "Which train do you mean?"), undefined);
  for (const { id } of LANGUAGES)
    if (id !== "en") assert.match(ask(id, "Which district is Kalna in, A or B?")!, /^Kalna .+\? A .+ B\?$/, id);
});
test("a hospital is looked for near the town, not near two villages with its name", async () => {
  const near: string[] = [];
  const at = (name: string, district: string) => ({ name, district, state: "Tamil Nadu" });
  const ask = async (town: object | null) =>
    prepare(
      {
        goal: "Government hospital near Senji",
        siteId: "places",
        search: "Senji",
        local: "செஞ்சி",
        state: "Tamil Nadu",
        home: ["Tamil Nadu"],
      },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async () => [at("Senji", "Tiruvallur"), at("Senji", "Vellore")],
        findTown: async () => town as never,
        findPages: async () => [],
        findHospital: async (place) => {
          near.push(place.district);
          return { url: "https://nominatim.openstreetmap.org/ui/details.html?osmtype=N&osmid=1", note: "" };
        },
      },
    );
  assert.equal((await ask(at("Gingee", "Viluppuram"))).clarify, undefined);
  assert.equal((await ask(at("Senji", "Vellore"))).clarify, undefined);
  assert.deepEqual(near, ["Viluppuram", "Vellore"]);
  assert.match((await ask(null)).clarify!, /Which district is Senji in, Tiruvallur or Vellore/);
});
test("a town heard as two words is found, and its onion price is not looked up on a weather site", async () => {
  const asked: string[] = [];
  const priced: string[] = [];
  const ask = async (words: string) =>
    prepare(
      {
        goal: "Current price of onion in Lassal village",
        words,
        siteId: "villageweather",
        item: "Onion",
        search: "Lassal",
        home: ["Maharashtra"],
      },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async (name) => {
          asked.push(name);
          return name === "Lassalgaon" ? [{ name: "Lasalgaon", district: "Nashik", state: "Maharashtra" }] : [];
        },
        findClosest: async () => null,
        findPages: async () => [],
        findForecast: async () => assert.fail("a price is no forecast"),
        findPrice: async (place) => {
          priced.push(place.name);
          return { url: "https://mandibhavindia.in/en/mandi/maharashtra/nashik/lasalgaon", note: "" };
        },
      },
    );
  assert.equal((await ask("Lassal gavala kandyacha bhava"))?.places?.[0]?.district, "Nashik");
  assert.deepEqual([asked[0], priced], ["Lassalgaon", ["Lasalgaon"]]);
  asked.length = 0;
  await ask("lassal madhye kandyacha bhava");
  assert.equal(asked.includes("Lassalgaon"), false);
});
test("the caller's own word for a village counts more than the one the planner wrote", async () => {
  const akkalkuwa = { name: "Akkalkuwa", district: "Nandurbar", state: "Maharashtra" };
  const akkalkot = { name: "Akkalkot", district: "Solapur", state: "Maharashtra" };
  const office = async (names: string[]) =>
    [akkalkuwa, akkalkot].filter((place) => names.some((name) => place.name.toLowerCase().startsWith(name)));
  // "In Akkalkuwa" ends in -vyat, and a vowel is written that nobody says.
  for (const heard of ["akkalakovya", "akkalakova", "Akkalkovya"])
    assert.equal((await closestPlace(heard, "", ["Maharashtra"], office))?.name, "Akkalkuwa", heard);
  const opened: string[] = [];
  const ask = async (search: string, local: string) => {
    const ready = await prepare(
      {
        goal: `Will it rain tomorrow in ${search}?`,
        siteId: "villageweather",
        search,
        local,
        state: "Maharashtra",
        home: ["Maharashtra"],
      },
      {
        ...answerDeps({ routes: new Routes(null) }),
        findPlaces: async (name) => [akkalkuwa, akkalkot].filter((place) => place.name === name),
        findClosest: (name, words, home) => closestPlace(name, words, home, office),
        findOnMap: async () => null,
        findPages: async () => [],
        findForecast: async (place) => {
          opened.push(place.name);
          return null;
        },
      },
    );
    return ready.goal;
  };
  assert.match(await ask("Akkalkot", "अक्कलकोव्या"), /Akkalkuwa in Nandurbar district/);
  await ask("Akkalkot", "अक्कलकोट");
  assert.deepEqual([...new Set(opened)], ["Akkalkuwa", "Akkalkot"]);
});
