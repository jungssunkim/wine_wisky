import type { Bottle, TastingEntry } from "../types";
import { bottles as examples } from "./mockBottles";
import { localDay } from "../lib/tastingInsights";

/** Fictional details, prices and dates for an isolated, resettable trial.
 * Never pass these records to the real cabinet's commit or backup path. */
export function createDemoBottles(now = new Date()): Bottle[] {
  const day = (ago: number) => { const d = new Date(now); d.setDate(d.getDate() - ago); return localDay(d); };
  const tasting = (id: string, ago: number, rating: number, note: string, flavors: string[]): TastingEntry =>
    ({ id, date: day(ago), rating, note, flavors, serving: "니트" });
  const common = examples.map((b, i): Bottle => ({
    ...structuredClone(b), id: "trial-" + b.id, entrySource: "manual",
    quantity: b.status === "owned" ? (i === 0 ? 3 : i === 1 ? 2 : 1) : 0,
    purchaseDate: day(85 - i * 5), purchasePlace: i % 2 ? "예시 주류점 B" : "예시 주류점 A",
    ...(b.status === "finished" ? { finishedAt: day(20 + i), remainingMl: 0 } : {}),
    ...(i < 2 ? { openedAt: day(18 - i * 5), remainingMl: i === 0 ? 390 : 125, favorite: true, ageYears: 12 } : {}),
    tastings: [
      tasting("trial-tasting-" + i + "-1", 4 + i * 3, b.rating ?? 4, b.note, b.category === "wine" ? ["과일","산미"] : i === 1 ? ["스모키","오크"] : ["과일","꿀"]),
      ...(i < 4 ? [tasting("trial-tasting-" + i + "-2", 45 + i * 5, 4.2, "이전 시음 기록 샘플", b.category === "wine" ? ["오크","탄닌"] : ["바닐라","오크"])] : [])
    ],
    ...(i === 0 ? { purchaseHistory: [
      { id: "trial-price-1", date: day(160), price: 109000, volumeMl: 700, place: "예시 주류점 A" },
      { id: "trial-price-2", date: day(105), price: 92000, volumeMl: 700, place: "예시 주류점 B" }
    ] } : {})
  }));
  const extra: Bottle[] = [
    { id:"trial-makgeolli", name:"밤빛 쌀 막걸리 (예시)", shortName:"쌀 막걸리", brand:"예시 양조장", category:"makgeolli", country:"대한민국", abv:6, volumeMl:750, price:4500, status:"owned", note:"쌀의 고소함과 산뜻한 산미.", pairings:["전","김치전","파전"], shape:"sake", tone:"clear", entrySource:"manual", quantity:2, openedAt:day(2), remainingMl:300, bestBefore:day(-5), storageMethod:"냉장", purchaseDate:day(3), purchasePlace:"예시 마트", tastings:[tasting("trial-makgeolli-t1",2,4.1,"부드러운 단맛",["쌀","산미","탄산"])] },
    { id:"trial-gin", name:"포레스트 드라이 진 (예시)", shortName:"드라이 진", brand:"예시 증류소", category:"gin", country:"대한민국", abv:42, volumeMl:700, price:45000, status:"owned", note:"주니퍼와 시트러스.", pairings:["치즈","해산물","샐러드"], shape:"tall", tone:"clear", entrySource:"manual", quantity:1, purchaseDate:day(9), purchasePlace:"예시 주류점 A" },
    { id:"trial-wish", name:"싱글몰트 18년 (구매 예정 예시)", shortName:"싱글몰트 18", brand:"", category:"whisky", country:"Scotland", abv:0, volumeMl:700, price:0, priceIsUnknown:true, status:"wishlist", quantity:0, note:"예시 구매 예정 제품", pairings:[], shape:"classic", tone:"amber", entrySource:"manual" }
  ];
  return [...common, ...extra];
}
