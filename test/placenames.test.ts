import assert from "node:assert/strict";
import { test } from "node:test";
import { closestPlace, type Place, placesNamed, sameState, sound, spellings } from "../src/operator/placenames.ts";

test("Kannada town spellings select the actual postal record, never a neighbouring office", async () => {
  const office = { name: "Mulbagal", district: "Kolar", state: "Karnataka", pincode: "563131" };
  for (const name of ["Mulbagilu", "Mulabagilu"]) {
    const offices = await placesNamed(name, "Kolar", async (names) =>
      names.includes("mulbagal") ? [office, { ...office, name: "Mulbagal Bazar" }] : [],
    );
    assert.deepEqual(offices, [office]);
  }
});

test("an Odia spoken ending is resolved against its named district and postal record", async () => {
  const listed = { name: "Bhawanipatna", district: "Kalahandi", state: "Odisha", pincode: "766001" };
  const ask = async (names: string[]) => (names.includes("bhawanipatna") ? [listed] : []);
  assert.deepEqual(await placesNamed("Bhabanipatana", "Kalahandi district", ask), [listed]);
  assert.deepEqual(await placesNamed("Bhabanipatana", "another district", ask), []);
});

test("postal and forecast state aliases never match adjacent states", async () => {
  assert.ok(sameState("State of Meghālaya", "Meghalaya"));
  assert.ok(sameState("Andaman & Nicobar", "Andaman and Nicobar Islands"));
  assert.ok(sameState("Puducherry", "Pondicherry"));
  assert.ok(!sameState("Puducherry", "Tamil Nadu"));
  const offices = await placesNamed("Bahour", "Puducherry", async (names) =>
    names.includes("bahoor")
      ? [
          { name: "Bahoor", district: "Pondicherry", state: "Puducherry", pincode: "607402" },
          { name: "Bahoura", district: "Gaya", state: "Bihar", pincode: "824220" },
        ]
      : [],
  );
  assert.deepEqual(
    offices.map((row) => row.pincode),
    ["607402"],
  );
});

const LIST: Place[] = [
  { name: "Angallu", district: "Chittoor", state: "Andhra Pradesh" },
  { name: "Kodangallu", district: "Dakshina Kannada", state: "Karnataka" },
  { name: "Kalugumalai", district: "Tuticorin", state: "Tamil Nadu" },
  { name: "Karimpur", district: "Nadia", state: "West Bengal" },
  { name: "Karimpur", district: "Nawanshahr", state: "Punjab" },
];
/** Like the real list: finds names that contain the exact letters. */
const list = async (names: string[]) =>
  LIST.filter((place) => names.some((name) => place.name.toLowerCase().includes(name)));

test("one name in many spellings sounds the same", () => {
  for (const [a, b] of [
    ["Angallu", "Angalu"],
    ["Kazhugumalai", "Kalugumalai"],
    ["Bhawanipatna", "Bhavanipatna"],
    ["Mulabagilu", "Mulabagillu"],
    ["Angallu", "Angal"],
  ] as const)
    assert.equal(sound(a), sound(b));
  assert.notEqual(sound("Rampur"), sound("Ramgarh"));
  assert.ok(spellings("Angalu").includes("angallu"));
  assert.ok(spellings("Kazhugumalai").includes("kalugumalai"));
});
test("finds the real spelling, and not other places that only contain the name", async () => {
  assert.deepEqual(
    (await placesNamed("Angalu", "", list)).map((place) => place.name),
    ["Angallu"],
  );
  assert.deepEqual(
    (await placesNamed("Angal", "", list)).map((place) => place.name),
    ["Angallu"],
  );
  assert.equal((await placesNamed("Kazhugumalai", "", list))[0]!.name, "Kalugumalai");
});
test("the district or state the caller said comes first, and the others are kept for asking", async () => {
  assert.equal((await placesNamed("Karimpur", "Karimpur in Nawanshahr", list))[0]!.state, "Punjab");
  assert.equal((await placesNamed("Karimpur", "Karimpur West Bengal", list))[0]!.district, "Nadia");
  assert.equal((await placesNamed("Karimpur", "", list)).length, 2);
});
test("a broken list never stops the call", async () => {
  assert.deepEqual(
    await placesNamed("Angallu", "", async () => {
      throw new Error("offline");
    }),
    [],
  );
});
test("a shared name goes to the state where the caller's language is spoken, unless they said another", async () => {
  const two = async () => [
    { name: "Maddur", district: "Chittoor", state: "Andhra Pradesh" },
    { name: "Maddur", district: "Mandya", state: "Karnataka" },
  ];
  assert.equal((await placesNamed("Maddur", "price in Maddur", two, ["Karnataka"]))[0]!.district, "Mandya");
  assert.equal((await placesNamed("Maddur", "Maddur, Chittoor district", two, ["Karnataka"]))[0]!.district, "Chittoor");
});

test("a village is also found when its second vowel was misheard", async () => {
  const at = (name: string, district: string, state: string): Place => ({ name, district, state });
  const offices = [
    at("Dommaladinne", "Kurnool", "Andhra Pradesh"),
    at("Dommasandra", "Bangalore", "Karnataka"),
    at("Dommat", "Medak", "Telangana"),
    at("Dommeru", "West Godavari", "Andhra Pradesh"),
  ];
  // The real list finds names by their first letters.
  const list = async (names: string[]) =>
    offices.filter((one) => names.some((name) => one.name.toLowerCase().startsWith(name)));
  const home = ["Andhra Pradesh", "Telangana"];
  for (const heard of ["Dommira", "Dommera", "Dommiru"])
    assert.equal((await closestPlace(heard, `Brinjal in ${heard}`, home, list))?.name, "Dommeru", heard);
  assert.equal(await closestPlace("Dommira", "Brinjal in Dommira", ["Odisha"], list), null);
});

test("a misheard village finds the one place that sounds closest, in the caller's own states", async () => {
  const at = (name: string, district: string, state: string): Place => ({ name, district, state });
  const offices = [
    at("Akkalkot", "Solapur", "Maharashtra"),
    at("Akkalkuwa", "Nandurbar", "Maharashtra"),
    at("Akkalkavi", "Gadag", "Karnataka"),
  ];
  const asked: string[][] = [];
  const list = async (names: string[]) => (asked.push(names), offices);
  assert.equal((await closestPlace("Akkalkavu", "Will it rain?", ["Maharashtra"], list))?.name, "Akkalkuwa");
  assert.deepEqual(asked, [["akkalk"]]);
  // A state the caller named counts too.
  assert.equal((await closestPlace("Akkalkavu", "Will it rain in Karnataka?", [], list))?.name, "Akkalkavi");
  // Too different, too short, or two that are equally close: then nothing is guessed.
  assert.equal(await closestPlace("Akkalpadu", "", ["Maharashtra"], list), null);
  assert.equal(await closestPlace("Akkal", "", ["Maharashtra"], list), null);
  assert.equal(
    await closestPlace("Ramapurxm", "", ["Telangana"], async () => [
      at("Ramapuram", "Suryapet", "Telangana"),
      at("Ramapuram", "Khammam", "Telangana"),
    ]),
    null,
  );
});
