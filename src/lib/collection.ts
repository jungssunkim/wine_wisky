import type { Bottle } from "../types";
export type SortOrder = "default" | "name" | "rating" | "price-low" | "price-high";
export type InventoryFilter = "all" | "opened" | "unrecorded" | "low" | "favorite";

// No opening date/remaining-volume information is not proof of a sealed bottle.
// Remaining volume describes the active bottle, not the whole product quantity.
export function matchesInventory(bottle: Bottle, filter: InventoryFilter): boolean {
  if (bottle.status !== "owned") return false;
  const hasOpeningRecord = !!bottle.openedAt || (bottle.remainingMl !== undefined && bottle.remainingMl < bottle.volumeMl);
  switch (filter) {
    case "opened": return hasOpeningRecord;
    case "unrecorded": return !hasOpeningRecord;
    case "low": return bottle.remainingMl !== undefined && bottle.volumeMl > 0 && bottle.remainingMl / bottle.volumeMl <= 0.25;
    case "favorite": return bottle.favorite === true;
    default: return true;
  }
}

export function inventoryDescription(bottle: Bottle): string {
  if (bottle.remainingMl !== undefined) return `잔량 ${bottle.remainingMl.toLocaleString("ko-KR")} / ${bottle.volumeMl.toLocaleString("ko-KR")} ml`;
  return bottle.openedAt ? "개봉 · 잔량 미기록" : "개봉 정보 없음";
}

export function sortBottles(bottles: Bottle[], order: SortOrder): Bottle[] {
  return [...bottles].sort((a, b) => {
    if (order === "name") return a.name.localeCompare(b.name, "ko");
    if (order === "rating") return (b.rating ?? -1) - (a.rating ?? -1);
    if (order === "price-low" || order === "price-high") {
      if (!!a.priceIsUnknown !== !!b.priceIsUnknown) return a.priceIsUnknown ? 1 : -1;
      if (a.priceIsUnknown && b.priceIsUnknown) return 0;
      return order === "price-low" ? a.price - b.price : b.price - a.price;
    }
    return 0;
  });
}
export function matchesBottle(bottle: Bottle, query: string): boolean {
  const normalized = (value: string) => value.normalize("NFKC").toLowerCase();
  const searchable = normalized([bottle.name, bottle.shortName, bottle.barcode ?? "", bottle.brand, bottle.country, bottle.region ?? "", bottle.purchasePlace ?? "", bottle.note, bottle.tastingNote ?? "", bottle.style ?? "", bottle.ingredients ?? "", ...(bottle.tastings ?? []).map(t => t.note + " " + t.flavors.join(" "))].join(" "));
  return normalized(query.trim()).split(/\s+/).every(term => searchable.includes(term));
}
