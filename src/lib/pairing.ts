import type { Bottle } from "../types";

const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, "");
// Explicit equivalent food names only; no category-based or partial-word inference.
const aliases = [
  ["치즈", "cheese"], ["스테이크", "steak"], ["초콜릿", "초콜렛", "chocolate"],
  ["피자", "pizza"], ["파스타", "pasta"], ["삼겹살", "pork belly"],
  ["초밥", "스시", "sushi"],
];
export function foodKey(value: string): string {
  const key = normalize(value);
  return aliases.find(group => group.some(item => normalize(item) === key))?.[0] ?? key;
}
// A finished open bottle may have 0ml while sealed inventory remains available.
// Legacy records without quantity retain their historical single-bottle meaning.
export function isAvailableForPairing(b: Bottle): boolean {
  return b.status === "owned" && (b.quantity ?? 1) > 0 && (b.remainingMl !== 0 || (b.quantity ?? 1) > 1);
}
export function availableFoods(bottles: Bottle[]): string[] {
  const seen = new Set<string>();
  return bottles.filter(b => isAvailableForPairing(b)).flatMap(b => b.pairings).filter(food => {
    const key = foodKey(food);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
export function findPairings(bottles: Bottle[], food: string) {
  const key = foodKey(food);
  if (!key) return [];
  return bottles.filter(b => isAvailableForPairing(b)).flatMap(bottle => {
    const matchedFood = bottle.pairings.find(item => foodKey(item) === key);
    return matchedFood ? [{ bottle, matchedFood }] : [];
  });
}

const rules: {foods:string[];categories:Bottle["category"][];reason:string}[]=[
 {foods:["삼겹살","바비큐","스테이크","갈비"],categories:["wine","whisky","soju","beer"],reason:"구운 고기의 풍미와 어울릴 수 있는 주류 종류입니다."},
 {foods:["파전","김치전","빈대떡","전"],categories:["makgeolli","yakju"],reason:"전과 전통 발효주의 조합을 고려한 후보입니다."},
 {foods:["회","사시미","초밥","굴"],categories:["sake","cheongju","wine"],reason:"해산물과 비교적 산뜻한 주류를 고려한 후보입니다."},
 {foods:["치킨","튀김","피자"],categories:["beer","wine","makgeolli"],reason:"기름진 음식과 상쾌한 주류의 조합을 고려한 후보입니다."},
 {foods:["초콜릿","디저트"],categories:["whisky","brandy","liqueur"],reason:"디저트와 풍부한 향의 조합을 고려한 후보입니다."}
];
export function suggestByCategory(bottles:Bottle[],food:string){
 const rule=rules.find(r=>r.foods.some(f=>foodKey(f)===foodKey(food)));if(!rule)return [];
 const excluded=new Set(findPairings(bottles,food).map(v=>v.bottle.id));
 return bottles.filter(b=>isAvailableForPairing(b)&&!excluded.has(b.id)&&rule.categories.includes(b.category)).sort((a,b)=>(b.rating??-1)-(a.rating??-1)).slice(0,5).map(bottle=>({bottle,reason:rule.reason}));
}
