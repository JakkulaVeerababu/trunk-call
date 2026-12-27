import { proceeds, type QuoteBook } from "./markets.ts";
import { type Pickup, pickupValue } from "./offer.ts";

export interface TradeInput {
  quantityKg: number;
  marketPerKg: number;
  pickupPerKg: number;
  transport: number;
  commissionPct: number;
  minimum: number;
  spoilagePct?: number;
  deductions?: number;
}

const decimal = (value: number, max: number, scale = 100) =>
  value >= 0 && value <= max && Math.round(value * scale) / scale === value;

/** All external amounts in rupees. A published price can have 4 decimal places
 * per kg (one paisa per quintal). Negotiated bids are in whole paise per kg. */
export function negotiate(input: TradeInput) {
  const {
    quantityKg,
    marketPerKg,
    pickupPerKg,
    transport,
    commissionPct,
    minimum,
    spoilagePct = 0,
    deductions = 0,
  } = input;
  if (
    !decimal(quantityKg, 1_000_000, 1000) ||
    !quantityKg ||
    !decimal(marketPerKg, 1_000_000, 10_000) ||
    !marketPerKg ||
    !decimal(transport, 10_000_000) ||
    !decimal(minimum, 1_000_000_000) ||
    !decimal(commissionPct, 100) ||
    !decimal(spoilagePct, 100)
  )
    return null;
  const costs = { transport, commissionPct, spoilagePct };
  const market = proceeds(Math.round(marketPerKg * 10_000), quantityKg, costs);
  const pickup = pickupValue(quantityKg, { perKg: pickupPerKg, deductions }, market.net);
  if (!pickup) return null;
  const extra = Math.round(minimum * 100);
  const ceiling = pickup.gap + market.transport;
  // Invert the actual rounded proceeds. A continuous formula can be off by
  // a paisa on the commission or the weight after spoilage.
  const covers = (bid: number) => proceeds(bid * 100, quantityKg, costs).net >= pickup.net + extra;
  let lo = 0,
    hi = 100_000_000;
  const possible = covers(hi);
  while (possible && lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (covers(mid)) hi = mid;
    else lo = mid + 1;
  }
  return {
    marketNet: market.net / 100,
    pickupNet: pickup.net / 100,
    gain: pickup.gap / 100,
    maximumFare: ceiling < extra ? null : (ceiling - extra) / 100,
    breakEvenFare: ceiling < 0 ? null : ceiling / 100,
    minimumPickupPerKg: pickup.target / 100,
    minimumMarketPerKg: possible ? lo / 100 : null,
  };
}

/** Server only. Use the original book on every turn, never a text summary or
 * an assumption from a previous what-if as evidence for a new alert. */
export interface TradeContext {
  book: QuoteBook;
  pickup: Pickup;
  target?: string;
  minimum: number;
}

export function tradeContext(
  book?: QuoteBook,
  pickup?: Pickup,
  target?: string,
  minimum = 0,
): TradeContext | undefined {
  return book && pickup ? { book, pickup: { ...pickup }, target, minimum } : undefined;
}

/** An individual price or cost edit only changes the named destination.
 * Changes to the common load and pickup terms apply to every comparison. */
export function marketOptions(book: QuoteBook, selected: string, input: TradeInput) {
  const routes = [];
  for (const offer of book.offers) {
    const market = offer.market;
    const result = negotiate(
      market.name === selected
        ? input
        : {
            ...input,
            marketPerKg: offer.modal / 10000,
            transport: market.transport,
            commissionPct: market.commissionPct,
            spoilagePct: market.spoilagePct ?? 0,
          },
    );
    if (!result) return null;
    routes.push({ name: market.name, ...result });
  }
  return routes.sort((a, b) => b.marketNet - a.marketNet);
}
