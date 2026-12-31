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

/** Supplement only missing fields using verbatim lines from another OCR pass
 * of the SAME photo. Preserve all existing identity/numeric evidence and
 * reject conflicting interpretations. Never synthesize a brand or digits. */
export function supplementLabelEvidence(preferred:string, alternate:string, side:LabelSide="front"):string {
 if(!preferred.trim()||!alternate.trim()||preferred===alternate)return preferred;
 const a=extractLabelFields(preferred), b=extractLabelFields(alternate,a.category);
 // Detect disagreement before using the known category to interpret numeric values.
 const independent=extractLabelFields(alternate);
 if(a.category&&independent.category&&a.category!==independent.category)return preferred;
 const stable=["name","brand","category","country","region","ingredients","style","vintage","ageYears","abv","volumeMl"] as const;
 const present=(v:unknown)=>v!==undefined&&v!==null&&v!=="";
 if(stable.some(k=>present(a[k])&&present(b[k])&&a[k]!==b[k]))return preferred;
 const anchors=["name","brand","ingredients","ageYears"] as const;
 if(side==="front"&&!anchors.some(k=>present(a[k])&&a[k]===b[k]))return preferred;
 const targets=side==="back"?["abv","volumeMl"] as const:["vintage","country","region","ageYears","abv","volumeMl"] as const;
 const missing=targets.filter(k=>!present(a[k])&&present(b[k]));
 if(!missing.length)return preferred;
 const lines=alternate.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
 // Two neighboring lines allow a line-wrapped region such as Maule / Valley.
 const chunks=lines.flatMap((line,i)=>i+1<lines.length?[line,line+"\n"+lines[i+1]]:[line]);
 let result=preferred;
 let current=a;
 for(const chunk of chunks){
  if(result.includes(chunk)||result.length+chunk.length+1>2000)continue;
  const trial=result+"\n"+chunk;
  const fields=extractLabelFields(trial);
  // All already recognized fields must survive, and appended lines cannot
  // introduce an unrelated product name, brand, category or unexpected value.
  if(stable.some(k=>present(current[k])&&fields[k]!==current[k]))continue;
  if(stable.some(k=>!present(current[k])&&present(fields[k])&&(!missing.some(m=>m===k)||fields[k]!==b[k])))continue;
  if(!missing.some(k=>!present(current[k])&&fields[k]===b[k]))continue;
  result=trial;current=fields;
  if(missing.every(k=>current[k]===b[k]))break;
 }
 return result;
}

/** Compare both directions. A longer OCR pass can score higher even when it
 * misses the brand; recover its missing evidence into the intact identity
 * instead of preferring the anonymous result solely by field count. */
export function reconcileLabelEvidence(preferred:string,alternate:string,side:LabelSide="front"):string {
 const forward=supplementLabelEvidence(preferred,alternate,side);
 const reverse=supplementLabelEvidence(alternate,preferred,side);
 return reverse!==alternate&&labelQuality(reverse,side)>labelQuality(forward,side)?reverse:forward;
}
