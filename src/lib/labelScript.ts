import type { OcrLanguage } from "./labelOcr";
import { extractLabelFields } from "./labelFields";
import { labelQuality } from "./labelQuality";
import type { LabelSide } from "./labelQuality";

export type OcrSelection=OcrLanguage|"auto";
export const autoScriptModels=["kor","jpn","chi_sim"] as const;
/** A script heuristic for recognized text, not a language classifier on pixels.
 * Han-only text can be Japanese or Chinese; never claim certain language. */
export function supportsScript(text:string,model:OcrLanguage):boolean {
 const count=(re:RegExp)=>(text.match(re)??[]).length;
 const hangul=count(/\p{Script=Hangul}/gu);
 const kana=count(/[\p{Script=Hiragana}\p{Script=Katakana}]/gu);
 const han=count(/\p{Script=Han}/gu);
 if(model==="kor")return hangul>=2;
 if(model==="jpn"){
  const category=extractLabelFields(text).category;
  return kana>=2||(han>=3&&(category==="sake"||category==="shochu"));
 }
 if(model==="chi_sim")return han>=3&&kana<2&&hangul<2;
 return count(/\p{Script=Latin}/gu)>=3;
}
export function autoScriptScore(text:string,model:OcrLanguage,side:LabelSide):number {
 return labelQuality(text,side)+(model!=="eng"&&supportsScript(text,model)?12:0);
}
