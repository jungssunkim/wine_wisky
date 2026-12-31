import type { PurchasePriceEntry, BottleCompletion } from "../types";
import { validBarcode } from "./barcode";
export function isPurchaseDate(value: unknown): boolean {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= "0001-01-01";
}
export function validMetadata(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const b = value as Record<string, unknown>;
  return (b.barcode === undefined || validBarcode(b.barcode))
    && (b.purchaseDate === undefined || isPurchaseDate(b.purchaseDate))
    && (b.purchasePlace === undefined || typeof b.purchasePlace === "string" && b.purchasePlace.length <= 100)
    && (b.purchaseHistory === undefined || (Array.isArray(b.purchaseHistory) && b.purchaseHistory.length <= 100 && Array.from(b.purchaseHistory).every(validPurchasePrice) && new Set(b.purchaseHistory.map(p => p.id)).size === b.purchaseHistory.length))
    && (b.completionHistory === undefined || (Array.isArray(b.completionHistory) && b.completionHistory.length <= 999 && Array.from(b.completionHistory).every(validCompletion) && new Set(b.completionHistory.map(c => c.id)).size === b.completionHistory.length))
    && (b.ageYears === undefined || typeof b.ageYears === "number" && Number.isInteger(b.ageYears) && b.ageYears >= 0 && b.ageYears <= 200)
    && (b.quantity === undefined || (typeof b.quantity === "number" && Number.isInteger(b.quantity) && b.quantity >= 0 && b.quantity <= 999))
    && (b.openedAt === undefined || isPurchaseDate(b.openedAt))
    && (b.remainingMl === undefined || (typeof b.remainingMl === "number" && Number.isInteger(b.remainingMl) && b.remainingMl >= 0 && typeof b.volumeMl === "number" && b.remainingMl <= b.volumeMl))
    && (b.tastings === undefined || (Array.isArray(b.tastings) && b.tastings.length <= 200 && b.tastings.every(validTasting) && new Set(b.tastings.map(t => t.id)).size === b.tastings.length))
    && (b.bestBefore === undefined || isPurchaseDate(b.bestBefore))
    && (b.pasteurization === undefined || b.pasteurization === "pasteurized" || b.pasteurization === "unpasteurized")
    && ["style", "ingredients", "storageMethod"].every(k => b[k] === undefined || (typeof b[k] === "string" && (b[k] as string).length <= 100))
    && (b.vintage === undefined || typeof b.vintage === "number" && Number.isInteger(b.vintage) && b.vintage >= 1000 && b.vintage <= 9999);
}

function validTasting(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const t = value as Record<string, unknown>;
  return typeof t.id === "string" && t.id.length > 0 && t.id.length <= 200
    && isPurchaseDate(t.date) && typeof t.note === "string" && t.note.length <= 2000
    && (t.rating === undefined || (typeof t.rating === "number" && Number.isFinite(t.rating) && t.rating >= 0 && t.rating <= 5))
    && Array.isArray(t.flavors) && t.flavors.length <= 20 && t.flavors.every(v => typeof v === "string" && v.length > 0 && v.length <= 60)
    && (t.serving === undefined || typeof t.serving === "string" && t.serving.length <= 100);
}


export function validPurchasePrice(value: unknown): value is PurchasePriceEntry {
  if (!value || typeof value !== "object") return false;
  const p = value as Record<string, unknown>;
  return typeof p.id === "string" && p.id.length > 0 && p.id.length <= 200 &&
    isPurchaseDate(p.date) && typeof p.price === "number" && Number.isInteger(p.price) && p.price >= 0 && p.price <= 1000000000 &&
    typeof p.volumeMl === "number" && Number.isInteger(p.volumeMl) && p.volumeMl >= 1 && p.volumeMl <= 100000 &&
    (p.place === undefined || typeof p.place === "string" && p.place.length <= 100);
}

export function validCompletion(value: unknown): value is BottleCompletion {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  return typeof c.id === "string" && c.id.length > 0 && c.id.length <= 200
    && isPurchaseDate(c.date) && (c.openedAt === undefined || (isPurchaseDate(c.openedAt) && String(c.openedAt) <= String(c.date)))
    && typeof c.volumeMl === "number" && Number.isInteger(c.volumeMl) && c.volumeMl >= 1 && c.volumeMl <= 100000;
}
