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
