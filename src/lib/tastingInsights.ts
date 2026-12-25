import type { Bottle, TastingEntry } from "../types";
import { tasteProfile } from "./preferences";

export type TastingPeriod = "all" | "30" | "90";
export function localDay(date=new Date()):string {
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
export function analyzeTastings(bottles:Bottle[], period:TastingPeriod, category:string, today=localDay()) {
  const start=new Date(today+"T12:00:00");
  if(period!=="all")start.setDate(start.getDate()-Number(period)+1);
  const lower=period==="all"?"0001-01-01":localDay(start);
  const eligible=bottles.filter(b=>b.entrySource==="manual"&&b.status!=="wishlist"&&(category==="all"||b.category===category));
  const entries:Array<{bottle:Bottle;tasting:TastingEntry}>=[];
  const flavorMap=new Map<string,{sessions:number;byProduct:Map<string,number[]>}>();
  const perProduct:Array<{bottle:Bottle;average:number;ratings:number}>=[];
  for(const bottle of eligible){
    const within=(bottle.tastings??[]).filter(t=>t.date>=lower&&t.date<=today);
    for(const tasting of within){
      entries.push({bottle,tasting});
      for(const tag of new Set(tasting.flavors.map(f=>f.trim()).filter(Boolean))){
        const row=flavorMap.get(tag)??{sessions:0,byProduct:new Map<string,number[]>()};
        row.sessions++;
        if(tasting.rating!==undefined){
          const ratings=row.byProduct.get(bottle.id)??[];
          ratings.push(tasting.rating);row.byProduct.set(bottle.id,ratings);
        }
        flavorMap.set(tag,row);
      }
    }
    const ratings=within.flatMap(t=>t.rating===undefined?[]:[t.rating]);
    // Old undated summary ratings only count in the all-time product average.
    if(period==="all"&&!bottle.tastings?.length&&bottle.rating!==undefined)ratings.push(bottle.rating);
    if(ratings.length)perProduct.push({bottle,ratings:ratings.length,average:ratings.reduce((s,n)=>s+n,0)/ratings.length});
  }
  const byCategory=new Map<string,number[]>();
  for(const p of perProduct){const old=byCategory.get(p.bottle.category)??[];old.push(p.average);byCategory.set(p.bottle.category,old);}
  const flavors=[...flavorMap].map(([tag,{sessions,byProduct}])=>{
    const means=[...byProduct.values()].map(r=>r.reduce((s,n)=>s+n,0)/r.length);
    return {tag,sessions,ratedProducts:means.length,average:means.length?means.reduce((s,n)=>s+n,0)/means.length:undefined};
  }).sort((a,b)=>b.sessions-a.sessions||a.tag.localeCompare(b.tag,"ko"));
  return {
    sessions:entries.length,
    ratedSessions:entries.filter(e=>e.tasting.rating!==undefined).length,
    tastedProducts:new Set(entries.map(e=>e.bottle.id)).size,
    ratedProducts:perProduct.length,
    average:perProduct.length?perProduct.reduce((s,p)=>s+p.average,0)/perProduct.length:undefined,
    byCategory:[...byCategory].map(([category,ratings])=>({category,count:ratings.length,average:ratings.reduce((s,n)=>s+n,0)/ratings.length})).sort((a,b)=>b.average-a.average||b.count-a.count),
    flavors,
    top:perProduct.sort((a,b)=>b.average-a.average||b.ratings-a.ratings||a.bottle.name.localeCompare(b.bottle.name,"ko")).slice(0,5),
    recent:entries.sort((a,b)=>b.tasting.date.localeCompare(a.tasting.date)||a.bottle.name.localeCompare(b.bottle.name,"ko")).slice(0,5),
    // Suggestions use all-time evidence, not filters hiding data. Exclude
    // future dates so mistyped future observations cannot influence picks.
    picks:tasteProfile(bottles.map(b=>b.tastings?.length?{...b,tastings:b.tastings.filter(t=>t.date<=today),rating:undefined}:b)).picks
  };
}
