import type { Bottle } from "../types";
import { categories } from "../data/categories";
import { makeScanDraft } from "../data/productCatalog";
import { extractLabelFields, type NumericLabelConflict } from "./labelFields";

const key=(value:string)=>value.normalize("NFKD").replace(/(\p{Script=Latin})\p{M}+/gu,"$1").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const generic=/^(?:wine|red wine|white wine|whisky|whiskey|beer|sake|vodka|gin|rum|soju|makgeolli|cabernet sauvignon|merlot|chardonnay|와인|레드 와인|화이트 와인|위스키|소주|막걸리|맥주|사케)$/i;
const meaningful=(value:string)=>value.length>=5 && !generic.test(value);
const conflicts=(a:string|undefined,b:string|undefined)=>!!a&&!!b&&key(a)!==key(b);

/** Only exact label identity candidates from previously registered user data.
 * No fuzzy prefix match: 12-year and 18-year editions must never be conflated. */
export function matchSavedLabels(raw:string, bottles:Bottle[], rear=""):Bottle[] {
 const numericConflicts=new Set<NumericLabelConflict>();
 const front=extractLabelFields(raw,undefined,numericConflicts);
 const hints=extractLabelFields(raw+"\n"+rear,front.category,numericConflicts);
 // Conflicting edition evidence must not produce an apparently exact
 // match, even when the recognized name equals a previous registration.
 if(numericConflicts.has("vintage")||numericConflicts.has("ageYears"))return [];
 const exact=new Set(raw.split(/\r?\n/).map(key).filter(meaningful));
 const inferred=front.name?key(front.name):"";
 if(meaningful(inferred))exact.add(inferred);
 const unique=new Map<string,Bottle>();
 for(const bottle of bottles) {
  if(bottle.entrySource!=="manual"||bottle.status==="wishlist")continue;
  const name=key(bottle.name);
  if(!meaningful(name)||!exact.has(name))continue;
  if(hints.category&&hints.category!==bottle.category)continue;
  if(hints.vintage!==undefined&&bottle.vintage!==undefined&&hints.vintage!==bottle.vintage)continue;
  if(hints.ageYears!==undefined&&bottle.ageYears!==undefined&&hints.ageYears!==bottle.ageYears)continue;
  if(conflicts(hints.ingredients,bottle.ingredients)||conflicts(hints.country,bottle.country)||conflicts(hints.region,bottle.region))continue;
  const identity=JSON.stringify([name,bottle.category,key(bottle.brand),bottle.vintage??null,bottle.ageYears??null,key(bottle.country),key(bottle.region??""),key(bottle.ingredients??""),key(bottle.style??"")]);
  if(!unique.has(identity))unique.set(identity,bottle);
  if(unique.size>=8)break;
 }
 return [...unique.values()];
}
/** A new draft uses identity metadata only; no purchase facts, previous
 * vintage, tasting history, inventory state or images are silently inherited. */
export function makeSavedLabelDraft(raw:string,photo:string|undefined,reference:Bottle,rear=""):Bottle {
 const numericConflicts=new Set<NumericLabelConflict>();
 const draft=makeScanDraft(raw,photo,undefined,rear,numericConflicts);
 const category=draft.category==="other"?reference.category:draft.category;
 const appearance=categories.find(c=>c.value===category)!;
 return {...draft,
  name:reference.name,shortName:reference.name,brand:draft.brand||reference.brand,
  category,country:draft.country||reference.country,region:draft.region??reference.region,
  style:draft.style??reference.style,ingredients:draft.ingredients??reference.ingredients,
  ageYears:numericConflicts.has("ageYears")?undefined:draft.ageYears??reference.ageYears,
  shape:appearance.shape,tone:appearance.tone
 };
}
