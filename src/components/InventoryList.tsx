import { ChevronRight, Star } from "lucide-react";
import { BottleFigure } from "./BottleFigure";
import { inventoryDescription } from "../lib/collection";
import { categories } from "../data/categories";
import type { Bottle } from "../types";

export function InventoryList({ bottles, onBottle }: { bottles: Bottle[]; onBottle: (bottle: Bottle) => void }) {
  return <ul className="inventory-list" aria-label="보유 술 목록">
    {bottles.map(bottle => <li key={bottle.id}>
      <button type="button" className="inventory-row" aria-label={bottle.name} onClick={() => onBottle(bottle)}>
        <div className="inventory-thumbnail" aria-hidden="true"><BottleFigure bottle={bottle} /></div>
        <div className="inventory-info">
          <strong>{bottle.name}{bottle.favorite && <Star size={14} fill="currentColor" aria-label="즐겨찾기" />}</strong>
          <span>{categories.find(c => c.value === bottle.category)?.label} · {bottle.quantity ?? 1}병</span>
          <span>{inventoryDescription(bottle)}</span>
          {bottle.remainingMl !== undefined && bottle.volumeMl > 0 && <progress aria-label="현재 병 잔량" max={bottle.volumeMl} value={bottle.remainingMl} />}
          <span>{bottle.priceIsUnknown ? "구매가 미입력" : (bottle.entrySource === "manual" ? "병당 " : "예시 가격 ") + "₩" + bottle.price.toLocaleString("ko-KR")}</span>
        </div>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </li>)}
  </ul>;
}
