import type { Bottle, BottleCompletion } from "../types";
import { validCompletion, isPurchaseDate } from "./bottleMetadata";
import { localDay } from "./tastingInsights";

export function hasCompletionHistory(b: Bottle): boolean {
  return b.status === "finished" || !!b.completionHistory?.length;
}
export function latestCompletionDate(b: Bottle): string | undefined {
  const dated = (b.completionHistory ?? []).map(c => c.date);
  dated.sort();
  const latest=dated[dated.length-1];
  return b.status==="finished" && b.finishedAt && (!latest || b.finishedAt.replace(/\./g,"-")>=latest) ? b.finishedAt : latest;
}

/** One explicit completion consumes exactly one unit, never the entire stock. */
export function completeOneBottle(b: Bottle, id: string, date = localDay()): Bottle | undefined {
  const quantity = b.quantity ?? 1;
  if (b.status !== "owned" || !Number.isInteger(quantity) || quantity < 1 || quantity > 999 ||
      (b.completionHistory?.length ?? 0) >= 999 || b.completionHistory?.some(c => c.id === id)) return undefined;
  const entry: BottleCompletion = {id,date,volumeMl:b.volumeMl,
    openedAt:b.openedAt && b.openedAt <= date ? b.openedAt : undefined};
  if (!validCompletion(entry) || date > localDay() || (b.openedAt && b.openedAt > date)) return undefined;
  const remaining = quantity - 1;
  return {...b,quantity:remaining,status:remaining?"owned":"finished",finishedAt:remaining?undefined:date,
    openedAt:remaining?undefined:b.openedAt,remainingMl:remaining?undefined:0,
    completionHistory:[...(b.completionHistory??[]),entry]};
}

/** Only the explicit new-bottle action starts a known full bottle. */
export function openNextBottle(b: Bottle, date = localDay()): Bottle | undefined {
  if (b.status !== "owned" || (b.quantity??1)<1 || b.openedAt !== undefined || b.remainingMl !== undefined ||
      !isPurchaseDate(date) || date>localDay()) return undefined;
  return {...b,openedAt:date,remainingMl:b.volumeMl};
}
