import type { Bottle } from "../types";
import { validBarcode, normalizeBarcode, barcodeKey } from "./barcode";
import { isPurchaseDate } from "./bottleMetadata";

const normalize = (value:string) => value.normalize("NFKC").trim().replace(/\s+/g," ").toLocaleLowerCase("ko-KR");
/** Strong match only; different vintages, capacities, ABV or known barcode
 * conflicts must not be combined. No fuzzy spelling or OCR guess is merged. */
export function duplicateCandidates(incoming:Bottle, bottles:Bottle[]):Bottle[] {
  if(incoming.entrySource!=="manual"||incoming.status!=="owned")return [];
  return bottles.filter(b=>{
    if(b.id===incoming.id||b.entrySource!=="manual"||b.category!==incoming.category||
      b.volumeMl!==incoming.volumeMl||b.abv!==incoming.abv||b.vintage!==incoming.vintage||b.ageYears!==incoming.ageYears)return false;
    if(b.brand&&incoming.brand&&normalize(b.brand)!==normalize(incoming.brand))return false;
    const a=normalizeBarcode(b.barcode??""),c=normalizeBarcode(incoming.barcode??"");
    if(validBarcode(a)&&validBarcode(c))return barcodeKey(a)===barcodeKey(c);
    return normalize(b.name)===normalize(incoming.name);
  }).sort((a,b)=>Number(b.status==="owned")-Number(a.status==="owned"));
}

export function addStockQuantity(existing:Bottle,quantity:number):Bottle|undefined {
  const count=existing.quantity??1;
  if(existing.status!=="owned"||!Number.isInteger(quantity)||quantity<1||count+quantity>999)return undefined;
  return {...existing,quantity:count+quantity};
}
export function mergeAdditionalPurchase(existing:Bottle,incoming:Bottle):Bottle|undefined {
  if(!duplicateCandidates(incoming,[existing]).length || incoming.openedAt ||
    (incoming.remainingMl!==undefined&&incoming.remainingMl<incoming.volumeMl))return undefined;
  const next=addStockQuantity(existing,incoming.quantity??1);
  if(!next)return undefined;
  // Keep the existing price, date, labels, journals and open bottle unchanged.
  // A newly entered purchase price can be retained as an independent history.
  if(!incoming.priceIsUnknown&&incoming.purchaseDate&&isPurchaseDate(incoming.purchaseDate)){
    if((existing.purchaseHistory?.length??0)>=100)return undefined;
    return {...next,purchaseHistory:[...existing.purchaseHistory??[],{
      id:incoming.id,date:incoming.purchaseDate,price:incoming.price,volumeMl:incoming.volumeMl,place:incoming.purchasePlace
    }]};
  }
  return next;
}
