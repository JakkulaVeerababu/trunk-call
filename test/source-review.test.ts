import assert from "node:assert/strict";
import { test } from "node:test";
import { agmarknetRows, stageAgmarknet } from "../src/operator/agmarknet.ts";
import { crossChecks, parseBenchmarks, verifyBenchmarks } from "../src/operator/benchmarks.ts";
import { readOfficialCsv, reviewOfficialRows } from "../src/operator/market-export.ts";

const resource = "9ef84268-d588-465a-a308-a864a43d0070";
const day = "2026-12-27";
const single = {
  state: "Andhra Pradesh",
  district: "Annamayya",
  market: "Madanapalli",
  commodity: "Tomato",
  variety: "Red",
  grade: "FAQ",
  arrival_date: "27/12/2026",
  min_price: "2400",
  max_price: 3200,
  modal_price: "2800.01",
};
const envelope = { index_name: resource, count: "1", total: 1, offset: "0", records: [single] };
const book = {
  request: { item: "Tomato" },
  offers: [
    {
      market: { name: "Madanapalle Mandi", district: "Annamayya", state: "Andhra Pradesh" },
      grade: "Red · FAQ",
      date: day,
      modal: 280001,
    },
  ],
};

test("an operator can preview a whole government CSV without a credential or a live write", () => {
  const header = "State,District,Market,Commodity,Variety,Grade,Arrival Date,Min Price,Max Price,Modal Price";
  const line = '"Andhra Pradesh",Annamayya,Madanapalli,"Tomato",Red,"FAQ",27/12/2026,2400,3200,2800.01';
  const csv = "\uFEFF" + header + "\r\n" + line + "\r\n";
  const parsed = readOfficialCsv(csv, day);
  assert.deepEqual(readOfficialCsv(csv.replace("27/12/2026", "27-12-2026"), day), parsed);
  assert.deepEqual(parsed, agmarknetRows([single], day));
  assert.equal(crossChecks(book, parsed).length, 1);
  assert.deepEqual(reviewOfficialRows(parsed, day), {
    records: 1,
    destinations: 1,
    oldest: day,
    newest: day,
    reportDay: day,
  });
  for (const invalid of [
    header,
    csv.replace("Grade", "Market"),
    csv.replace("FAQ", ""),
    csv.replace("FAQ", "FAQ\n"),
    csv.replace("Red", '"Red"extra'),
    csv.replace("27/12/2026", "28/12/2026"),
    csv + line + ",",
    csv + '"' + line,
    csv.replace("2400", "4000"),
    csv.replace("Tomato", "=1+1"),
  ]) {
    assert.throws(() => readOfficialCsv(invalid, day));
  }
  assert.throws(() => reviewOfficialRows(parsed, "2027-01-03"));
  assert.throws(() => reviewOfficialRows(parsed, "2026-12-26"));
  assert.throws(() => reviewOfficialRows([], day));
});

test("official export preserves variety, grade, market, date and paise without inflating duplicate evidence", () => {
  const rows = agmarknetRows(envelope, day);
  assert.equal(rows[0]!.grade, "Red FAQ");
  assert.equal(rows[0]!.modalRupeesPerQuintal, 2800.01);
  const check = verifyBenchmarks(book, [...rows, ...rows]);
  assert.equal(check.problem, null);
  assert.equal(check.sources.length, 1);
  assert.match(check.sources[0]!.quotes[0]!, /2,800\.01 per quintal/);
  const conflict = agmarknetRows([{ ...single, modal_price: "2800.00" }], day);
  const blocked = verifyBenchmarks(book, [...rows, ...conflict]);
  assert.match(
    verifyBenchmarks(
      { request: { item: "Tomatoes" }, offers: [{ ...book.offers[0]!, itemAndGrade: "Tomato Red · FAQ" }] },
      conflict,
    ).problem!,
    /disagree/,
  );
  assert.deepEqual(blocked.sources, []);
  assert.match(blocked.problem!, /disagree/);
  for (const mismatch of [
    { grade: "A" },
    { variety: "Local" },
    { district: "Other" },
    { state: "Other" },
    { arrival_date: "26/12/2026" },
    { commodity: "Potato" },
    { market: "Madanapuram" },
  ])
    assert.deepEqual(crossChecks(book, agmarknetRows([{ ...single, ...mismatch }], day)), []);
});

test("rejects ambiguous units, partial responses, bad dates and price columns, missing grades and arbitrary links", () => {
  for (const mismatch of [
    { unit: "INR/kg" },
    { grade: "" },
    { variety: "NA" },
    { modal_price: 3500 },
    { min_price: 3001 },
    { arrival_date: "28/12/2026" },
    { arrival_date: "31/11/2026" },
    { modal_price: "2.2e3" },
    { modal_price: 2400.012 },
    { modal_price: true },
    { Commodity: "Other" },
    { token: "hidden" },
  ])
    assert.throws(() => agmarknetRows([{ ...single, ...mismatch }], day));
  for (const mismatch of [{ offset: 1 }, { total: 2 }, { count: 0 }, { index_name: "other" }])
    assert.throws(() => agmarknetRows({ ...envelope, ...mismatch }, day));
  const row = agmarknetRows([single], day)[0]!;
  for (const url of ["https://data.gov.in/path?x=secret", "https://data.gov.in/%23token", "https://data.gov.in:999/"])
    assert.throws(() => parseBenchmarks([{ ...row, url }]));
});

test("government staging uses only fixed pages, validates complete pagination, and redacts provider errors", async () => {
  let count = 0;
  const rows = await stageAgmarknet(
    "demo_key",
    async (input, options) => {
      const url = new URL(String(input));
      assert.equal(url.origin, "https://api.data.gov.in");
      assert.equal(url.pathname, "/resource/" + resource);
      assert.equal(options?.redirect, "error");
      assert.equal(Number(url.searchParams.get("offset")), count);
      return Response.json({
        ...envelope,
        total: 2,
        offset: count++,
        records: [{ ...single, market: "Market " + count }],
      });
    },
    day,
  );
  assert.equal(rows.length, 2);
  assert.doesNotMatch(JSON.stringify(rows), /demo_key/);
  await assert.rejects(
    stageAgmarknet(
      "demo_key",
      async (url) => {
        throw Error(String(url));
      },
      day,
    ),
    { message: "Government data fetch failed. Existing checks retained." },
  );
  await assert.rejects(stageAgmarknet("demo_key", async () => Response.json({ ...envelope, total: 2 }), day));
});
