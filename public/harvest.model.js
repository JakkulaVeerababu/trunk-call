const day = 86400000;
export function dateIST(at = Date.now()) {
  return new Date(at + 19800000).toISOString().slice(0, 10);
}
function check(ok, why) {
  if (!ok) throw new Error(why);
}
function place(s) {
  check(typeof s === "string" && s.length <= 86, "Use a short market, district and state.");
  const parts = s
    .normalize("NFC")
    .split(",")
    .map((x) => x.trim().replace(/\s+/g, " "));
  check(
    parts.length === 3 && parts.every((x) => /^[\p{L}\p{M}][\p{L}\p{M} .'-]{0,46}$/u.test(x) && !x.includes("..")),
    "Enter market, district and state, separated by commas. Use place names only.",
  );
  return parts.join(", ");
}
function amount(n, max = 1000000, min = 0) {
  check(
    typeof n === "number" && Number.isSafeInteger(n) && n >= min && n <= max,
    "Check the quantities and charges. Enter whole kilograms and at most two decimal places for money.",
  );
  return n;
}
export function plan(raw) {
  const { crop, date } = raw;
  check(["Tomato", "Onion", "Brinjal", "Potato"].includes(crop), "Select a supported crop.");
  check(
    typeof date === "string" &&
      /^20\d\d-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date),
    "Choose a valid date.",
  );
  const routes = [raw.first, raw.second].map((x) => ({
    place: place(x.place),
    fare: amount(x.fare),
    fee: amount(x.fee, 10000),
  }));
  const [first, second] = routes;
  check(
    first.place.split(",")[0].toLowerCase() !== second.place.split(",")[0].toLowerCase(),
    "Choose two different markets.",
  );
  return {
    date,
    crop,
    kg: amount(raw.kg, 100000, 1),
    first,
    second,
    bid: amount(raw.bid, 1000000, 1),
    charges: amount(raw.charges, 100000000),
    target: amount(raw.target, 99999, 1),
  };
}
export function estimate(raw, quote) {
  const p = plan(raw);
  const pickup = p.kg * p.bid - p.charges;
  const result = { pickup, goal: pickup + 100 * p.target };
  check(pickup >= 0, "Deductions exceed the pickup offer.");
  if (!quote) return result;
  const { option } = quote;
  check(option === "first" || option === "second", "Choose your destination.");
  const route = p[option],
    gross = p.kg * amount(quote.rate, 1000000, 1);
  const commission = Math.round((gross * route.fee) / 10000);
  const net = gross - commission - route.fare * 100;
  return {
    ...result,
    gross,
    commission,
    net,
    delta: net - pickup,
    maxFare: Math.floor((gross - commission - result.goal) / 100),
    meets: net >= result.goal,
  };
}
export function settlement(raw, sale) {
  const p = plan(raw);
  return amount(sale.kg, p.kg, 1) * amount(sale.rate, 1000000, 1) - amount(sale.charges, 100000000);
}
export function instructions(raw, now = Date.now()) {
  const p = plan(raw);
  const tomorrow = dateIST(now + day),
    today = dateIST(now);
  const route = (r) => r.place + " (₹" + r.fare + " per trip, " + r.fee / 100 + "% commission)";
  const draft =
    "Compare net proceeds for " +
    p.kg +
    " kg of " +
    p.crop +
    " at " +
    route(p.first) +
    " and " +
    route(p.second) +
    ". Use comparable mandi prices.";
  const market = p.first.place.split(",")[0];
  const relative = p.date === tomorrow ? "tomorrow" : p.date === today ? "today" : null;
  return {
    draft,
    weather: relative ? "Will it rain in " + p.first.place + " " + relative + "?" : null,
    reminder:
      relative && Date.parse(p.date + "T08:00:00+05:30") > now
        ? "Remind me " + relative + " at 8 AM to check my " + p.crop.toLowerCase() + " harvest."
        : null,
    pickup: "Compare pickup at ₹" + p.bid / 100 + " per kg with ₹" + p.charges / 100 + " deductions.",
    alert:
      relative && Date.parse(p.date + "T09:45:00+05:30") > now
        ? "Call me " +
          relative +
          " before 10 AM if " +
          market +
          " beats pickup by at least ₹" +
          p.target +
          ". Call me either way."
        : null,
  };
}
export function readBook(value, now = Date.now()) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 24).flatMap((r) => {
    try {
      if (
        !Number.isSafeInteger(r.at) ||
        r.at > now ||
        now - r.at >= 30 * day ||
        typeof r.id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(r.id)
      )
        return [];
      const p = plan(r.plan);
      estimate(p);
      let sale;
      if (r.sale) {
        const { kg, rate, charges } = r.sale;
        sale = { kg, rate, charges };
        settlement(p, sale);
      }
      return [{ id: r.id, at: r.at, plan: p, ...(sale ? { sale } : {}) }];
    } catch {
      return [];
    }
  });
}
