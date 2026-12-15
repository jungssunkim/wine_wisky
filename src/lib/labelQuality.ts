import { extractLabelFields } from "./labelFields";

export type LabelSide = "front" | "back";
/** Rank usable label evidence, not raw character count. Never splice
 * conflicting recognitions or fabricate missing product facts. */
export function labelQuality(text:string,side:LabelSide="front"):number {
 const h=extractLabelFields(text);
 const count=(text.match(/[\p{L}\p{N}]/gu)??[]).length;
 const readable=Math.min(count,70)/7;
 if(side==="back")return readable+45*Number(h.abv!==undefined)+45*Number(h.volumeMl!==undefined);
 return readable+30*Number(!!h.category)+20*Number(!!h.name)+
   20*Number(!!h.ingredients)+12*Number(!!h.country)+12*Number(!!h.region)+
   16*Number(h.vintage!==undefined)+16*Number(h.ageYears!==undefined)+
   6*Number(h.abv!==undefined)+6*Number(h.volumeMl!==undefined);
}
export function labelIsAdequate(text:string,side:LabelSide="front"):boolean {
 const h=extractLabelFields(text);
 if(side==="back")return h.abv!==undefined&&h.volumeMl!==undefined;
 const count=(text.match(/[\p{L}\p{N}]/gu)??[]).length;
 if(count<20||!h.category||!h.name)return false;
 if(h.category==="wine")return !!h.ingredients&&!!(h.country||h.region)&&h.vintage!==undefined;
 return !!(h.ageYears!==undefined||h.abv!==undefined||h.volumeMl!==undefined||h.country);
}
