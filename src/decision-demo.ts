import { mandiRow, marketSpelling } from "./operator/market-data.ts";
import { type Comparison, type ComparisonResult, type QuoteBook } from "./operator/markets.ts";
import { negotiate } from "./operator/negotiation.ts";
import { advantageAlert, advantageCondition, pickupValue } from "./operator/offer.ts";
import { findSite } from "./operator/sites.ts";
import { inIndia } from "./when.ts";

// A self-contained exercise. Never send these prices to a live task, shared
// price cache or user history. Only the threshold and outage can be changed.
const day = "2026-12-27";
const at = (time: string) => inIndia(day, time)!;
const request: Comparison = {
  item: "Tomato",
  quantityKg: 500,
  markets: [
    { name: "Madanapalle", district: "Annamayya", state: "Andhra Pradesh", transport: 600, commissionPct: 0 },
    { name: "Chittoor", district: "Chittoor", state: "Andhra Pradesh", transport: 1400, commissionPct: 2 },
  ],
};
const buyer = { perKg: 29, deductions: 0 };
const pickup = pickupValue(request.quantityKg, buyer, 0)!.net / 100;

function sampleBook(time: string, price: number): QuoteBook {
  return {
    request,
    checkedAt: at(time),
    offers: request.markets.map((market) => {
      const grade = "Demo Red";
      const modal = market.name === "Chittoor" ? price * 100 : 2800;
      const row = mandiRow(["Tomato", grade, "₹2000", "₹4000", "₹" + modal, day].join("\t"))!;
      const name = marketSpelling(market.name, market.district, market.state);
      return {
        ...row,
        market,
        grade,
        url: findSite("mandis")!.page!({ ...market, name }),
        quotes: [row.row, "Sample only · ₹/quintal"],
      };
    }),
  };
}

type Outcome = "met" | "short" | "unavailable";
type Step = {
  time: string;
  price: number | null;
  net: number | null;
  gain: number | null;
  decision: Outcome | "wait" | "retry";
};

export function decisionDemo(query: URLSearchParams) {
  const raw = query.get("minimum") ?? "500",
    unavailable = query.get("unavailable") ?? "0";
  if (
    !/^[1-9]\d{0,4}$/.test(raw) ||
    !/^[01]$/.test(unavailable) ||
    query.getAll("minimum").length > 1 ||
    query.getAll("unavailable").length > 1
  )
    return null;
  const minimum = Number(raw);
  const condition = advantageCondition(
    sampleBook("07:00", 33),
    {
      date: day,
      before: "10:00",
      eitherWay: true,
      minimum,
      target: "Chittoor",
      baseline: "pickup",
    },
    buyer,
    at("07:00"),
  );
  if (!condition?.finalAt) throw new Error("Sample price check unavailable");
  const steps: Step[] = [];
  for (const [time, value] of [
    ["07:00", 33],
    ["08:00", null],
    ["08:30", 34],
    ["09:45", 34],
  ] as const) {
    const price = unavailable === "1" ? null : value;
    const result: ComparisonResult =
      price == null
        ? { status: "failed", reason: "Simulated outage", steps: 1 }
        : {
            status: "done",
            book: sampleBook(time, price),
            site: "Sample prices",
            answer: "",
            quotes: [],
            official: false,
            support: null,
            url: "",
            steps: 2,
          };
    const report = advantageAlert(request, condition, result, at(time));
    const final = at(time) >= condition.finalAt;
    const verified = "margin" in report;
    const decision = report.met ? "met" : final ? (verified ? "short" : "unavailable") : verified ? "wait" : "retry";
    steps.push({
      time,
      decision,
      price: verified ? price : null,
      net: verified ? report.target / 100 : null,
      gain: verified ? report.margin / 100 : null,
    });
    if (decision !== "wait" && decision !== "retry") {
      // These alternatives are a calculation on the last *verified* sample.
      // No stale estimate survives the outage case.
      const alternatives =
        verified && price !== null
          ? [
              [500, 1400],
              [500, 2200],
              [300, 1400],
            ].map((pair) => {
              const [quantityKg, transport] = pair as [number, number];
              const deal = negotiate({
                quantityKg,
                transport,
                marketPerKg: price,
                pickupPerKg: buyer.perKg,
                commissionPct: 2,
                minimum,
              });
              if (!deal) throw Error("Invalid sample costs");
              return { quantityKg, transport, ...deal };
            })
          : [];
      return { sample: true, minimum, pickup, outcome: decision, steps, alternatives };
    }
  }
  throw new Error("Sample did not reach its final check");
}
