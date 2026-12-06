import type { Bottle } from "../types";

const normalize = (value: string) => value.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, "");
// Explicit equivalent food names only; no category-based or partial-word inference.
const aliases = [
  ["치즈", "cheese"], ["스테이크", "steak"], ["초콜릿", "초콜렛", "chocolate"],
  ["피자", "pizza"], ["파스타", "pasta"], ["삼겹살", "pork belly"],
  ["초밥", "스시", "sushi"],
  ["치킨","fried chicken","후라이드치킨","프라이드치킨"], ["회","사시미","sashimi"], ["바비큐","바베큐","bbq","barbecue"], ["굴","oyster","oysters"], ["파전","해물파전"], ["곱창","막창"],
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
 {foods:["초콜릿","디저트"],categories:["whisky","brandy","liqueur"],reason:"디저트와 풍부한 향의 조합을 고려한 후보입니다."},
 {foods:["치즈"],categories:["wine","whisky","beer","brandy"],reason:"치즈의 풍미와 주류의 균형을 고려한 후보입니다."},
 {foods:["파스타"],categories:["wine","beer"],reason:"파스타 소스에 따라 어울릴 수 있는 주류입니다."},
 {foods:["곱창","족발","보쌈"],categories:["soju","beer","makgeolli","wine"],reason:"기름진 고기와 함께 고려할 수 있는 주류입니다."},
 {foods:["마라탕","훠궈","양꼬치"],categories:["beer","baijiu","huangjiu"],reason:"향신료가 강한 음식에 대한 일반적인 후보입니다."},
 {foods:["장어","야키토리","닭꼬치"],categories:["sake","shochu","beer","wine"],reason:"구이 요리와 함께 고려할 수 있는 주류입니다."}
];
// Style signals are only based on explicit user-entered metadata, not bottle color or invented tasting notes.
function styleBonus(b:Bottle,food:string):{score:number;reason?:string}{
 const style=(b.style??"").normalize("NFKC").toLowerCase();
 const key=foodKey(food);
 const inGroup=(foods:string[])=>foods.some(f=>foodKey(f)===key);
 if(b.category==="wine"){
  if(inGroup(["스테이크","갈비","바비큐","삼겹살"])&&/레드|red|카베르네|cabernet|쉬라즈|shiraz|syrah/.test(style))return {score:4,reason:"등록된 레드 와인 스타일과 구운 고기의 조합"};
  if(inGroup(["회","초밥","굴"])&&/화이트|white|스파클링|sparkling|샴페인|champagne/.test(style))return {score:4,reason:"등록된 화이트·스파클링 스타일과 해산물의 조합"};
  if(inGroup(["치킨","튀김"])&&/스파클링|sparkling|샴페인|champagne/.test(style))return {score:4,reason:"등록된 스파클링 스타일과 튀김의 조합"};
 }
 if(b.category==="beer"&&inGroup(["치킨","튀김","마라탕","훠궈"])&&/라거|lager|필스너|pilsner/.test(style))return {score:3,reason:"등록된 라거 스타일과 기름지거나 매운 음식의 조합"};
 return {score:0};
}
export function suggestByCategory(bottles:Bottle[],food:string){
 const rule=rules.find(r=>r.foods.some(f=>foodKey(f)===foodKey(food)));if(!rule)return [];
 const excluded=new Set(findPairings(bottles,food).map(v=>v.bottle.id));
 return bottles.filter(b=>isAvailableForPairing(b)&&!excluded.has(b.id)&&rule.categories.includes(b.category)).map(bottle=>{
  const style=styleBonus(bottle,food);const ownRating=bottle.entrySource!=="demo"?bottle.rating:undefined;
  const reasons=[style.reason??rule.reason];if(ownRating!==undefined)reasons.push("내 평점 "+ownRating+"/5");if(bottle.favorite&&bottle.entrySource!=="demo")reasons.push("즐겨찾기");
  return {bottle,reason:reasons.join(" · "),score:style.score+(ownRating??0)*0.4+(bottle.favorite&&bottle.entrySource!=="demo"?0.5:0)};
 }).sort((a,b)=>b.score-a.score).slice(0,5);
}
