import type { Bottle } from "../types";

export type NumericLabelConflict = "abv" | "volumeMl" | "vintage" | "ageYears";
type LabelFields = Partial<Pick<Bottle,"name"|"brand"|"category"|"country"|"region"|"ingredients"|"style"|"vintage"|"ageYears"|"abv"|"volumeMl">>;
const normalize=(s:string)=>s.normalize("NFKC").replace(/\u00ad/g,"").replace(/[‐‑–—]/g,"-");
const key=(s:string)=>normalize(s).normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu,"$1").normalize("NFC").toLowerCase();
const varieties: [RegExp,string,string][] = [
 [/\bcabernet\s+sauvignon\b|카베르네\s*소비뇽/i,"Cabernet Sauvignon","레드"],
 [/\bcabernet\s+franc\b/i,"Cabernet Franc","레드"],
 [/\bpinot\s+noir\b|피노\s*누아/i,"Pinot Noir","레드"],
 [/\bmerlot\b|메를로/i,"Merlot","레드"],
 [/\b(?:syrah|shiraz)\b|쉬라즈|시라즈/i,"Syrah / Shiraz","레드"],
 [/\bmalbec\b|말벡/i,"Malbec","레드"],
 [/\bcarmenere\b|카르메네르/i,"Carménère","레드"],
 [/\btempranillo\b/i,"Tempranillo","레드"],
 [/\bsangiovese\b/i,"Sangiovese","레드"],
 [/\bnebbiolo\b/i,"Nebbiolo","레드"],
 [/\bzinfandel\b/i,"Zinfandel","레드"],
 [/\bchardonnay\b|샤르도네/i,"Chardonnay","화이트"],
 [/\bsauvignon\s+blanc\b|소비뇽\s*블랑/i,"Sauvignon Blanc","화이트"],
 [/\briesling\b|리슬링/i,"Riesling","화이트"],
 [/\bpinot\s+(?:grigio|gris)\b/i,"Pinot Gris / Grigio","화이트"],
 [/\bchenin\s+blanc\b/i,"Chenin Blanc","화이트"],
 [/\bgewurztraminer\b/i,"Gewürztraminer","화이트"],
 [/\bmoscato\b|\bmuscat\b|모스카토/i,"Moscato / Muscat","화이트"]
];
// Only known multiword grape terms get a narrowly bounded typo correction.
// This does not fuzzy-match brands, vintages, product variants or arbitrary names.
function oneEdit(a:string,b:string):boolean {
 if(a===b)return true;
 if(Math.abs(a.length-b.length)>1)return false;
 let i=0,j=0,edits=0;
 while(i<a.length&&j<b.length){
  if(a[i]===b[j]){i++;j++;continue;}
  if(++edits>1)return false;
  if(a.length>=b.length)i++;
  if(b.length>=a.length)j++;
 }
 return edits+(a.length-i)+(b.length-j)<=1;
}
const multiwordVarieties:Record<string,string[]>={
 "Cabernet Sauvignon":["cabernet sauvignon"],"Cabernet Franc":["cabernet franc"],
 "Sauvignon Blanc":["sauvignon blanc"],"Pinot Noir":["pinot noir"],
 "Pinot Gris / Grigio":["pinot gris","pinot grigio"],"Chenin Blanc":["chenin blanc"]
};
function grapesIn(value:string){
 const normalized=key(value);
 const words=normalized.match(/[a-z]+/g)??[];
 return varieties.filter(([pattern,name])=>{
  if(pattern.test(normalized))return true;
  // A curved bottle can hide the last two letters of SAUVIGNON. Accept
  // this specific, long prefix only next to the intact word CABERNET.
  // Do not extrapolate a brand, year, or an unrelated truncated variety.
  if(name==="Cabernet Sauvignon" && /\bcabernet[ \t]+sauvign\b/i.test(normalized))return true;
  return (multiwordVarieties[name]??[]).some(phrase=>{
   const [first,second]=phrase.split(" ");
   // One word must be exact, and the corrected word must have >= 5 letters.
   return words.some((word,i)=>i+1<words.length&&(
    (word===first&&second.length>=5&&oneEdit(words[i+1],second))||
    (words[i+1]===second&&first.length>=5&&oneEdit(word,first))
   ));
  });
 });
}
const regions: [RegExp,string,string][] = [
 [/\bmaule\s+valley\b|\bvalle\s+del\s+maule\b/i,"Maule Valley","Chile"],
 [/\bmaipo\s+valley\b|\bvalle\s+del\s+maipo\b/i,"Maipo Valley","Chile"],
 [/\bcolchagua\s+valley\b|\bvalle\s+de\s+colchagua\b/i,"Colchagua Valley","Chile"],
 [/\bcasablanca\s+valley\b/i,"Casablanca Valley","Chile"],
 [/\bcentral\s+valley\b(?=[\s\S]*\bchile\b)/i,"Central Valley","Chile"],
 [/\bmendoza\b/i,"Mendoza","Argentina"],
 [/\bbarossa\s+valley\b/i,"Barossa Valley","Australia"],
 [/\bmarlborough\b/i,"Marlborough","New Zealand"],
 [/\bnapa\s+valley\b/i,"Napa Valley","United States"],
 [/\b(?:bordeaux)\b/i,"Bordeaux","France"],
 [/\b(?:bourgogne|burgundy)\b/i,"Burgundy","France"],
 [/\bchampagne\b/i,"Champagne","France"],
 [/\brioja\b/i,"Rioja","Spain"],
 [/\b(?:toscana|tuscany)\b/i,"Tuscany","Italy"],
 [/\b(?:speyside)\b/i,"Speyside","Scotland"],
 [/\bislay\b/i,"Islay","Scotland"]
];
const countries: [RegExp,string][] = [
 [/\b(?:chile|chilean)\b|칠레/i,"Chile"],[/\bargentina\b|아르헨티나/i,"Argentina"],
 [/\bfrance\b|\bproduit de france\b|프랑스/i,"France"],[/\bitaly\b|\bitalia\b|이탈리아/i,"Italy"],
 [/\bspain\b|\bespana\b|스페인/i,"Spain"],[/\bportugal\b|포르투갈/i,"Portugal"],
 [/\baustralia\b|호주/i,"Australia"],[/\bnew zealand\b|뉴질랜드/i,"New Zealand"],
 [/\b(?:united states|usa)\b|미국/i,"United States"],[/\bscotland\b|\bscotch whisky\b|스코틀랜드/i,"Scotland"],
 [/\bireland\b|\birish whiskey\b|아일랜드/i,"Ireland"],[/\bjapan\b|일본|日本/i,"Japan"],
 [/\b(?:south korea|republic of korea)\b|대한민국/i,"South Korea"],[/\bgermany\b|\bdeutschland\b|독일/i,"Germany"],
 [/\bsouth africa\b|남아프리카/i,"South Africa"]
];
const classes: [RegExp,Bottle["category"]][]=[
 [/\b(?:whisky|whiskey|bourbon)\b|위스키|ウイスキー/i,"whisky"],
 [/\b(?:cognac|brandy|armagnac)\b|브랜디|코냑/i,"brandy"],
 [/\b(?:gin)\b|런던\s*드라이\s*진/i,"gin"],[/\brum\b|럼주/i,"rum"],
 [/\b(?:tequila|mezcal)\b|데킬라|테킬라/i,"tequila"],[/\bvodka\b|보드카/i,"vodka"],
 [/\b(?:liqueur|liquer)\b|리큐르/i,"liqueur"],
 [/\b(?:makgeolli|makkoli)\b|막걸리/i,"makgeolli"],
 [/\bsoju\b|소주/i,"soju"],[/\bshochu\b|焼酎/i,"shochu"],
 [/\b(?:baijiu)\b|白酒|백주/i,"baijiu"],[/\bhuangjiu\b|黄酒/i,"huangjiu"],
 [/\b(?:sake|junmai|ginjo|daiginjo)\b|純米|大吟醸|사케/i,"sake"],
 [/\b(?:beer|lager|pilsner|ipa|stout)\b|맥주/i,"beer"],
 [/\b(?:fruit wine)\b|과실주/i,"fruitwine"],
 [/\b(?:yakju)\b|약주/i,"yakju"],[/\bcheongju\b|청주/i,"cheongju"]
];
function one<T>(values:T[]):T|undefined {const set=[...new Set(values)];return set.length===1?set[0]:undefined;}
function title(s:string){return s===s.toUpperCase() && /[A-Z]/.test(s)?s.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase()):s;}
const descriptive=/^(?:limited edition|oak aged|gran reserva|grand reserve|grande reserve|reserva|reserve|riserva|estate bottled|bottled|produced|product of|imported|contains|government warning|alcohol|alc\.?|net contents|d\.?\s*o\.?|aoc|docg?|appellation|vintage|since|est\.?)\b/i;
// Numeric label lines are never product identities, including the known
// doubled mL OCR suffix, and localized volume/degree notation.
const numericLabelLine=(s:string)=>/^(?:\d+(?:[.,]\d+)?\s*%|\d+(?:[.,]\d+)?\s*(?:ml{1,2}|cl|litres?|liters?|l|㎖|밀리리터|도|度)(?![\p{L}\p{N}])|(?:19|20)\d{2}(?!\d)|\d{1,3}\s*years?\s+old\b)/iu.test(s);
const noise=(s:string)=>s.length<3||!/\p{L}{3}/u.test(s)||/^[\d\s.,%]+$/.test(s)||descriptive.test(key(s))||numericLabelLine(s);
/** Extract only label-backed hints. No external catalog, invented brand,
 * default bottle volume, price, or assumed alcohol content. */
export function extractLabelFields(raw:string, knownCategory?:Bottle["category"], conflicts?:Set<NumericLabelConflict>):LabelFields {
 const numeric=(values:number[],field:NumericLabelConflict)=>{if(new Set(values).size>1)conflicts?.add(field);return one(values);};
 const text=normalize(raw.slice(0,4002));
 const flat=key(text.replace(/\s+/g," "));
 const lines=text.split(/\r?\n/).map(s=>s.trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N})]+$/gu,"")).filter(Boolean);
 const grapes=grapesIn(flat);
 const explicitMatches=classes.filter(([pattern])=>pattern.test(flat)).map(([,category])=>category);
 const explicit=one(explicitMatches);
 const wineEvidence=grapes.length>0||/\b(?:wine|vino|vin rouge|vin blanc|champagne|prosecco|cava)\b|와인/i.test(flat);
 const category=knownCategory??explicit??(!explicitMatches.length&&wineEvidence?"wine":undefined);
 const foundRegions=regions.filter(([p])=>p.test(flat));
 const region=one(foundRegions.map(([,r])=>r));
 // A region alone is a wine/spirit origin hint, not a product identity.
 const country=one([...countries.filter(([p])=>p.test(flat)).map(([,v])=>v),...foundRegions.map(([, ,v])=>v)]);
 // Prefer explicitly marked alcohol values over rice-polishing, grape,
 // agave, sugar and other percentages. An unmarked percent is a hint only.
 const abvTokens=[...text.matchAll(/(?:\b(?:alc(?:ohol)?\.?|abv)\s*[:.]?\s*|(?:알코올(?:분)?|알콜|도수|アルコール(?:分|度数)?|酒精度)\s*[:：]?\s*)?(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*%[ \t]*(?:vol\.?|abv|a\/v)?/gi)];
 const explicitAbvs=abvTokens.filter(m=>/alc|abv|vol|a\/v|알코올|알콜|도수|アルコール|酒精度/i.test(m[0]));
 const localizedAbvs=[...text.matchAll(/(?:알코올(?:분)?|알콜|도수|アルコール(?:分|度数)?|酒精度)\s*[:：]?\s*(\d{1,2}(?:[.,]\d)?)\s*(?:도|度)/g)];
 const plainAbvs=abvTokens.filter(m=>{
  const before=text.slice(Math.max(0,(m.index??0)-28),m.index??0);
  const after=text.slice((m.index??0)+m[0].length,(m.index??0)+m[0].length+25);
  return category!=="sake" && !/\b(?:rice|polishing|juice|grape|sugar|malt|agave|natural|fruit)\b|정미율|精米|원재료/i.test(before+" "+after);
 });
 const abvs=(explicitAbvs.length||localizedAbvs.length?[...explicitAbvs,...localizedAbvs]:plainAbvs)
   .map(m=>Number(m[1].replace(",","."))).filter(v=>v>=0&&v<=100);
 // OCR can duplicate the last L in a printed mL unit. Only accept that
 // exact unit typo; never guess or repair any numeric characters.
 const volumes=[...text.matchAll(/(?:^|[^\p{L}\p{N}.])(\d{1,5}(?:[.,]\d{1,3})?)\s*(ml{1,2}|cl|litres?|liters?|l|㎖|밀리리터)(?![\p{L}\p{N}])/giu)]
   .map(m=>Number(m[1].replace(",","."))* (/^(?:cl)$/i.test(m[2])?10:/^(?:l|litres?|liters?)$/i.test(m[2])?1000:1))
   .filter(v=>Number.isInteger(v)&&v>=1&&v<=100000);
 // OCR may collapse a separate vintage and appellation onto one line.
 // Only accept four intact digits, with explicit vintage wording or a
 // standalone year followed exclusively by a known region. Never repair digits.
 const vintageYears=lines.flatMap(line=>{
  const l=key(line);
  const explicit=[...l.matchAll(/(?:^|\s)(?:vintage|cosecha|millesime|annata|빈티지)\s*[:.]?\s*((?:19|20)\d{2})(?![\p{L}\p{N}])/giu)];
  if(explicit.length)return explicit.map(m=>Number(m[1]));
  const leading=l.match(/^((?:19|20)\d{2})(?:\s+(.+))?$/);
  if(!leading)return [];
  if(!leading[2])return [Number(leading[1])];
  const tail=leading[2].replace(/^d\.?\s*o\.?\s*[:.,]?\s*/i,"").trim();
  if(regions.some(([p])=>{const found=tail.match(p);return found?.[0]===tail;}))return [Number(leading[1])];
  return [];
 }).filter(v=>v<=new Date().getFullYear()+1);
 const age=category==="whisky"||category==="brandy"||category==="rum"?numeric([...flat.matchAll(/\b(\d{1,3})\s*(?:years?\s+old|year old|yo|years? aged)\b/g)].map(m=>Number(m[1])).filter(v=>v<=200),"ageYears"):undefined;
 const fields:LabelFields={category,country,region:foundRegions.length===1?region:undefined,abv:numeric(abvs,"abv"),volumeMl:numeric(volumes,"volumeMl"),ageYears:age};
 const fallback=lines.find(l=>!noise(l));
 if(category==="wine"){
  const style=/\b(?:champagne|prosecco|cava|sparkling|espumoso)\b/i.test(flat)?"스파클링":/\b(?:rose|rosado)\b/i.test(flat)?"로제":/\b(?:red wine|vino tinto|vin rouge)\b/i.test(flat)?"레드":/\b(?:white wine|vino blanco|vin blanc)\b/i.test(flat)?"화이트":one(grapes.map(([, ,s])=>s));
  const variety=grapes.map(([,v])=>v).join(", ");
  const tierPattern=/\b(?:gran reserva|grand reserve|grande reserve|reserva|reserve|riserva)\b/i;
  const tier=text.match(tierPattern)?.[0];
  const isDescriptor=(line:string)=>descriptive.test(key(line))||/\boak\s+ag(?:e|ed|ing)\b|\b(?:limited|umited)\s+edition\b/i.test(key(line));
  const viable=(line:string)=>line.length>=4&&!noise(line)&&!isDescriptor(line)&&!grapesIn(line).length
    &&!regions.some(([p])=>p.test(key(line)))&&!countries.some(([p])=>p.test(key(line)))
    &&!/\d+\s*(?:%|ml{1,2}\b|cl\b|l\b)/i.test(line)&&!/\b(?:wine|vino|whisky|whiskey|sake|beer)\b/i.test(line)
    &&!/^(?:de|del|du|des|di|da)\s+/i.test(line);
  // The brand usually precedes tier, illustration captions and varietal.
  // If it was unreadable, do not invent a name from footer/illustration noise.
  const marker=lines.findIndex(l=>isDescriptor(l)||grapesIn(l).length>0||tierPattern.test(key(l))||/^\d{4}$/.test(l));
  const header=marker<0?lines:lines.slice(0,marker);
  let brand="";
  const at=header.findIndex(viable);
  if(at>=0){
   brand=header[at];
   if(/^(?:de|del|du|des|di|da)\s+\p{L}/iu.test(header[at+1]??""))brand+=" "+header[at+1];
  }else if(header.length===1&&!noise(header[0])&&!isDescriptor(header[0])&&header[0].length>=4
   &&!grapesIn(header[0]).length&&!/^(?:de|del|du|des|di|da|product of)\s+/i.test(header[0])
   &&!countries.some(([p,country])=>p.test(key(header[0]))&&key(header[0])===key(country))){
   // A single brand line can legitimately include its country, e.g. ALMA DE CHILE.
   brand=header[0];
  }
  // Handle product name and tier on the same line, without treating the
  // varietal itself as the name of an unidentified wine.
  if(!brand&&marker===0){
   const line=lines[0];
   const tierAt=line.search(tierPattern);
   // A single OCR line may include an intact brand and exact varietal,
   // even without a reserve/riserva designation. Never fuzzy-split a name.
   const grapeOffsets=varieties.map(([pattern])=>line.search(pattern)).filter(i=>i>0);
   const boundaries=[tierAt,...grapeOffsets].filter(i=>i>0);
   if(boundaries.length){
    const prefix=line.slice(0,Math.min(...boundaries)).trim();
    if(prefix.length>=4&&!noise(prefix)&&!isDescriptor(prefix)&&!grapesIn(prefix).length
      &&!/\b(?:wine|vino|vin rouge|vin blanc)\b|와인/i.test(prefix)
      &&!regions.some(([p])=>p.test(key(prefix)))
      &&!countries.some(([p,country])=>p.test(key(prefix))&&key(prefix)===key(country))
      &&!/^(?:de|del|du|des|di|da|product of)\s+/i.test(prefix))brand=prefix;
   }
  }
  if(brand){
   fields.brand=title(brand).slice(0,100);
   fields.name=[fields.brand,tier?title(tier):"",...grapes.map(([,v])=>v)].filter(Boolean).join(" ").slice(0,100);
  }
  fields.ingredients=variety.slice(0,100)||undefined;
  fields.style=style;
  fields.vintage=numeric(vintageYears,"vintage");
 }else{
  fields.name=fallback?.slice(0,100);
  if(category==="whisky")fields.style=/\bsingle malt\b/i.test(flat)?"싱글몰트":/\bblended\b/i.test(flat)?"블렌디드":/\bbourbon\b/i.test(flat)?"버번":undefined;
  if(category==="sake")fields.style=/\bjunmai\s+daiginjo\b|純米大吟醸/i.test(flat)?"준마이 다이긴죠":/\bjunmai\s+ginjo\b|純米吟醸/i.test(flat)?"준마이 긴죠":/\bjunmai\b|純米/i.test(flat)?"준마이":undefined;
 }
 return fields;
}
