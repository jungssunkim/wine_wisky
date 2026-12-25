import type { Bottle } from "../types";
import { categories } from "./categories";
import { extractLabelFields, type NumericLabelConflict } from "../lib/labelFields";

export interface CatalogProduct {
  id: string; name: string; brand: string; country: string; abv: number;
  category?: Bottle["category"]; aliases?: string[];
  note: string; source: string; matches: (text: string) => boolean;
}
// A small, explicitly bounded catalogue checked against manufacturer pages on 2026-10-03.
// Volumes and prices vary by market and are not inferred from the catalogue.
export const productCatalog: CatalogProduct[] = [
  { id: "balvenie-doublewood-12", name: "The Balvenie DoubleWood 12", brand: "The Balvenie", country: "Scotland", abv: 40,
    note: "12년 숙성 싱글몰트 스카치 위스키. 병의 도수와 용량을 직접 확인해 주세요.",
    source: "https://www.williamgrant.com/nutritional-information/?brand-nutrition=glenfiddich",
    matches: t => /balvenie|발베니/.test(t) && /double\s*wood|더블우드/.test(t) && /\b12\b/.test(t) && !/\b(14|17|21|25|30)\b/.test(t) },
  { id: "johnnie-black", name: "Johnnie Walker Black Label", brand: "Johnnie Walker", country: "Scotland", abv: 40,
    note: "12년 이상 숙성한 몰트·그레인 위스키를 블렌딩한 스카치 위스키.",
    source: "https://www.johnniewalker.com/en/our-whisky/core-range/johnnie-walker-black-label",
    matches: t => /johnnie\s*walker|조니\s*워커/.test(t) && /black\s*label|블랙\s*라벨/.test(t) && !/double|더블/.test(t) },
  { id: "glenfiddich-12", name: "Glenfiddich 12 Year Old", brand: "Glenfiddich", country: "Scotland", abv: 40,
    note: "12년 숙성 싱글몰트 스카치 위스키. 병의 도수와 용량을 직접 확인해 주세요.",
    source: "https://www.williamgrant.com/nutritional-information/?brand-nutrition=glenfiddich",
    matches: t => /glenfiddich|글렌피딕/.test(t) && /\b12\b/.test(t) && !/\b(14|15|18|21|30)\b/.test(t) },
  { id: "macallan-sherry-12", name: "The Macallan Sherry Oak 12", brand: "The Macallan", country: "Scotland", abv: 0,
    note: "셰리 시즈닝 오크통 숙성의 싱글몰트. 말린 과일과 생강·향신료 계열의 특징.",
    source: "https://www.themacallan.com/en-sg/single-malt-scotch-whisky/sherry-oak-12-years-old",
    matches: t => /macallan|맥캘란|맥켈란/.test(t) && /sherry\s*oak|셰리\s*오크|쉐리\s*오크/.test(t) && /\b12\b/.test(t) && !/double|triple|\b(18|25|30)\b/.test(t) },
  { ...{"id":"yamazaki-12","name":"Yamazaki 12 Years Old","brand":"Suntory","country":"Japan","category":"whisky","aliases":["야마자키 12","山崎 12","yamazaki 12"],"note":"일본 싱글몰트 위스키. 숙성 연수 12년.","source":"https://house.suntory.com/yamazaki-whisky/yamazaki-12-years-old","abv":0}, matches: t => /yamazaki|야마자키|山崎/.test(t) && /\b12\b/.test(t) && !/anniversary|기념|\b(18|25)\b/.test(t) },
  { ...{"id":"hakushu-12","name":"Hakushu 12 Years Old","brand":"Suntory","country":"Japan","category":"whisky","aliases":["하쿠슈 12","白州 12","hakushu 12"],"note":"일본 싱글몰트 위스키. 숙성 연수 12년.","source":"https://house.suntory.com/hakushu-whisky/hakushu-12-years-old","abv":0}, matches: t => /hakushu|하쿠슈|白州/.test(t) && /\b12\b/.test(t) && !/anniversary|기념|\b(18|25)\b/.test(t) },
  { ...{"id":"dassai-45","name":"DASSAI 45","brand":"Dassai","country":"Japan","category":"sake","aliases":["닷사이 45","다사이 45","獺祭 45","獺祭 四割五分"],"note":"준마이 다이긴죠 사케. 정미율 45%.","source":"https://dassai.com/kr/product/main/45.html","abv":0}, matches: t => /dassai|닷사이|다사이|獺祭/.test(t) && (/\b45\b/.test(t)||/四割五分/.test(t)) && !/sparkling|스파클링|発泡|\b(23|39)\b/.test(t) },
  { ...{"id":"penfolds-kh-sc","name":"Penfolds Koonunga Hill Shiraz Cabernet","brand":"Penfolds","country":"Australia","category":"wine","aliases":["펜폴즈 쿠눈가 힐 쉬라즈 카베르네","펜폴즈 쿠눙가 힐 시라즈 카베르네"],"note":"쉬라즈와 카베르네 소비뇽 블렌드 레드 와인. 빈티지와 도수는 병에서 확인하세요.","source":"https://www.penfolds.com/en-kr/koonunga-hill-shiraz-cabernet-8095704NV.html","abv":0}, matches: t => /penfolds|펜폴즈/.test(t)&&/koonunga\s*hill|쿠눈가\s*힐|쿠눙가\s*힐/.test(t)&&/shiraz|쉬라즈|시라즈/.test(t)&&/cabernet|카베르네/.test(t)&&!/seventy\s*six|76|세븐티/.test(t) },
  { ...{"id":"tanqueray-london-dry","name":"Tanqueray London Dry Gin","brand":"Tanqueray","country":"United Kingdom","category":"gin","aliases":["탱커레이 런던 드라이 진","텐커레이 런던 드라이 진"],"note":"런던 드라이 스타일 진. 시장별 도수와 용량은 병에서 확인하세요.","source":"https://www.tanqueray.com/en-GB/tanqueray-london-dry-gin","abv":0}, matches: t => /tanqueray|탱커레이|텐커레이/.test(t)&&/london\s*dry|런던\s*드라이/.test(t)&&!/\bten\b|\b10\b|no\s*ten|넘버텐|rangpur|랭푸르/.test(t) }
];
export function matchProducts(text: string) {
  const normalized = text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ");
  return productCatalog.filter(p => p.matches(normalized));
}
export function searchCatalog(query:string, category:string="all") {
  const key=query.normalize("NFKC").toLowerCase().replace(/\s+/g,"");
  return productCatalog.filter(p => (category==="all"||(p.category??"whisky")===category)&&(!key||[p.name,p.brand,...(p.aliases??[])].some(v=>v.normalize("NFKC").toLowerCase().replace(/\s+/g,"").includes(key))||p.matches(query.normalize("NFKC").toLowerCase())));
}
export function makeScanDraft(text: string, photo?: string, product?: CatalogProduct, backText = "", conflicts = new Set<NumericLabelConflict>()): Bottle {
  const knownCategory = product ? (product.category ?? "whisky") : undefined;
  const front = extractLabelFields(text, knownCategory, conflicts);
  // Preserve the front label's identity. Supplement only label-backed fields.
  // Parse the combined numeric evidence so conflicts stay unknown.
  const back = backText.trim() ? extractLabelFields(backText, front.category ?? knownCategory, conflicts) : undefined;
  const both = back ? extractLabelFields(text + "\n" + backText, knownCategory ?? front.category, conflicts) : front;
  const hints = back ? { ...both, name: front.name, brand: front.brand } : front;
  if(back){
    for(const field of ["abv","volumeMl","vintage","ageYears"] as const){
      if(front[field]!==undefined&&back[field]!==undefined&&front[field]!==back[field])conflicts.add(field);
    }
  }
  const category = hints.category ?? "other";
  const appearance = categories.find(c => c.value === category)!;
  return {
    id: "scan-draft", name: product?.name ?? hints.name ?? "",
    shortName: product?.name ?? hints.name ?? "", brand: product?.brand ?? hints.brand ?? "", category,
    country: product?.country ?? hints.country ?? "", region: hints.region,
    abv: conflicts.has("abv") ? 0 : hints.abv ?? (back ? 0 : product?.abv ?? 0), volumeMl: conflicts.has("volumeMl") ? 0 : hints.volumeMl ?? 0,
    vintage: conflicts.has("vintage")?undefined:hints.vintage, ingredients: hints.ingredients, style: hints.style, ageYears: conflicts.has("ageYears")?undefined:hints.ageYears,
    price: 0, priceIsUnknown: true, note: product?.note ?? "", pairings: [],
    shape: appearance.shape, tone: appearance.tone, status: "owned", entrySource: "manual", bottleImageUrl: photo,
    sourceLinks: product ? [{title: product.brand + " 공식 정보", url: product.source}] : undefined
  };
}
