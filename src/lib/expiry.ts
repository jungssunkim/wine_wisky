import type { Bottle } from "../types";
import { isAvailableForPairing } from "./pairing";
import { isPurchaseDate } from "./bottleMetadata";
export function localDay(date=new Date()){return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");}
export function expiryItems(bottles:Bottle[],today=localDay(),horizon=7){
 if(!isPurchaseDate(today)||!Number.isInteger(horizon)||horizon<0)return [];
 return bottles.filter(b=>b.entrySource!=="demo"&&isAvailableForPairing(b)&&b.bestBefore&&isPurchaseDate(b.bestBefore)).map(bottle=>({bottle,days:Math.round((Date.parse(bottle.bestBefore!+"T00:00:00Z")-Date.parse(today+"T00:00:00Z"))/86400000)})).filter(x=>x.days<=horizon).sort((a,b)=>a.days-b.days);
}
export function expiryLabel(days:number){return days<0?"표시 기한 "+(-days)+"일 경과":days===0?"표시 기한 오늘":"표시 기한 D-"+days;}
