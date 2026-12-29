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
  // Bounded calendar-month timeline: at most six months, including empty
  // months. Existing period/category filters apply, and partial months are
  // labeled with exact date ranges. Legacy undated ratings cannot enter it.
  const currentMonth=new Date(today+"T12:00:00");
  currentMonth.setDate(1);
  const oldestMonth=new Date(currentMonth);
  oldestMonth.setMonth(oldestMonth.getMonth()-5);
  const timelineStart=lower>localDay(oldestMonth)?lower:localDay(oldestMonth);
  const months:Array<{month:string;start:string;end:string;sessions:number;ratedProducts:number;average:number|undefined}>=[];
  const monthlyEntries=new Map<string,{sessions:number;ratings:Map<string,{sum:number;count:number}>}>();
  for(const {bottle,tasting} of entries) {
    if(tasting.date<timelineStart)continue;
    const key=tasting.date.slice(0,7);
    const group=monthlyEntries.get(key)??{sessions:0,ratings:new Map()};
    group.sessions++;
    if(tasting.rating!==undefined){
      const rating=group.ratings.get(bottle.id)??{sum:0,count:0};
      rating.sum+=tasting.rating;rating.count++;
      group.ratings.set(bottle.id,rating);
    }
    monthlyEntries.set(key,group);
  }
  for(const cursor=new Date(oldestMonth);cursor<=currentMonth;cursor.setMonth(cursor.getMonth()+1)){
    const monthStart=localDay(cursor);
    const last=new Date(cursor);last.setMonth(last.getMonth()+1);last.setDate(0);
    const monthEnd=localDay(last);
    if(monthEnd<timelineStart)continue;
    const month=monthStart.slice(0,7);
    const group=monthlyEntries.get(month);
    const means=group?[...group.ratings.values()].map(r=>r.sum/r.count):[];
    months.push({month,start:monthStart<timelineStart?timelineStart:monthStart,end:monthEnd>today?today:monthEnd,
      sessions:group?.sessions??0,ratedProducts:means.length,
      average:means.length?means.reduce((sum,n)=>sum+n,0)/means.length:undefined});
  }
  const history=entries.sort((a,b)=>b.tasting.date.localeCompare(a.tasting.date)||a.bottle.name.localeCompare(b.bottle.name,"ko")||a.tasting.id.localeCompare(b.tasting.id));
  const byCategory=new Map<string,number[]>();
  for(const p of perProduct){const old=byCategory.get(p.bottle.category)??[];old.push(p.average);byCategory.set(p.bottle.category,old);}
  const flavors=[...flavorMap].map(([tag,{sessions,byProduct}])=>{
    const means=[...byProduct.values()].map(r=>r.reduce((s,n)=>s+n,0)/r.length);
    return {tag,sessions,ratedProducts:means.length,average:means.length?means.reduce((s,n)=>s+n,0)/means.length:undefined};
  }).sort((a,b)=>b.sessions-a.sessions||a.tag.localeCompare(b.tag,"ko"));
  return {
    months, history,
    sessions:entries.length,
    ratedSessions:entries.filter(e=>e.tasting.rating!==undefined).length,
    tastedProducts:new Set(entries.map(e=>e.bottle.id)).size,
    ratedProducts:perProduct.length,
    average:perProduct.length?perProduct.reduce((s,p)=>s+p.average,0)/perProduct.length:undefined,
    byCategory:[...byCategory].map(([category,ratings])=>({category,count:ratings.length,average:ratings.reduce((s,n)=>s+n,0)/ratings.length})).sort((a,b)=>b.average-a.average||b.count-a.count),
    flavors,
    top:perProduct.sort((a,b)=>b.average-a.average||b.ratings-a.ratings||a.bottle.name.localeCompare(b.bottle.name,"ko")).slice(0,5),
    recent:history.slice(0,5),
    // Suggestions use all-time evidence, not filters hiding data. Exclude
    // future dates so mistyped future observations cannot influence picks.
    picks:tasteProfile(bottles.map(b=>b.tastings?.length?{...b,tastings:b.tastings.filter(t=>t.date<=today),rating:undefined}:b)).picks
  };
}
