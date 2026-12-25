import type { Bottle, PurchasePriceEntry } from "../types";

export const pricePer100Ml = (price: number, volumeMl: number) => price * 100 / volumeMl;
export const won = (value: number) => Math.round(value).toLocaleString("ko-KR") + "원";

export function currentPurchase(bottle: Bottle): { price: number; volumeMl: number; date?: string; place?: string } | undefined {
  // Demo, unknown-price and wishlist values are not actual purchase prices.
  if (bottle.entrySource !== "manual" || bottle.status === "wishlist" || bottle.priceIsUnknown ||
      !Number.isFinite(bottle.price) || bottle.volumeMl <= 0) return undefined;
  return {price:bottle.price,volumeMl:bottle.volumeMl,date:bottle.purchaseDate,place:bottle.purchasePlace};
}

export function sortedPurchaseHistory(history: PurchasePriceEntry[] = []) {
  return [...history].sort((a,b) => b.date.localeCompare(a.date));
}

export function purchaseComparison(bottle: Bottle) {
  const current = currentPurchase(bottle);
  const past = sortedPurchaseHistory(bottle.purchaseHistory);
  const points = [...(current ? [current] : []), ...past];
  const rates = points.map(p => pricePer100Ml(p.price,p.volumeMl));
  const dates = points.flatMap(p => p.date ? [p.date] : []).sort();
  return {
    current, past, count: points.length,
    low: rates.length ? Math.min(...rates) : undefined,
    high: rates.length ? Math.max(...rates) : undefined,
    latestDate: dates[dates.length-1]
  };
}
