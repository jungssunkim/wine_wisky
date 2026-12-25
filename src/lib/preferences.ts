import type { Bottle } from "../types";
import { isAvailableForPairing } from "./pairing";
export function tasteProfile(bottles:Bottle[]){
 const categories=new Map<Bottle["category"],{sum:number;n:number}>();
 const flavors=new Map<string,{sum:number;n:number;products:number}>();
 const personal=bottles.filter(b=>b.entrySource==="manual"&&b.status!=="wishlist");
 for(const b of personal){
  const ratings=b.tastings?.length?b.tastings.flatMap(t=>t.rating===undefined?[]:[t.rating]):b.rating===undefined?[]:[b.rating];
  if(ratings.length){const c=categories.get(b.category)??{sum:0,n:0};c.sum+=ratings.reduce((a,v)=>a+v,0)/ratings.length;c.n++;categories.set(b.category,c);}
  const byTag=new Map<string,number[]>();
  for(const t of b.tastings??[]){if(t.rating===undefined)continue;for(const tag of new Set(t.flavors.map(f=>f.trim()).filter(Boolean))){const values=byTag.get(tag)??[];values.push(t.rating);byTag.set(tag,values);}}
  for(const [tag,values] of byTag){const v=flavors.get(tag)??{sum:0,n:0,products:0};v.sum+=values.reduce((sum,n)=>sum+n,0)/values.length;v.n+=values.length;v.products++;flavors.set(tag,v);}
 }
 const byCategory=[...categories].map(([category,v])=>({category,count:v.n,average:v.sum/v.n})).sort((a,b)=>b.average-a.average||b.count-a.count);
 const byFlavor=[...flavors].map(([flavor,v])=>({flavor,count:v.n,products:v.products,average:v.sum/v.products})).sort((a,b)=>b.average-a.average||b.products-a.products);
 const picks=personal.filter(b=>isAvailableForPairing(b)).flatMap(b=>{const own=b.tastings?.flatMap(t=>t.rating===undefined?[]:[t.rating])??[];const rating=own.length?own.reduce((a,v)=>a+v,0)/own.length:b.tastings?.length?undefined:b.rating;const cat=byCategory.find(c=>c.category===b.category&&c.count>=2&&c.average>=4);
 if(rating!==undefined&&rating>=4)return [{bottle:b,score:rating+0.5,reason:"내 시음 평균 "+rating.toFixed(1)+"/5"}];
 if(rating===undefined&&cat)return [{bottle:b,score:cat.average,reason:"같은 주류 종류의 평가 "+cat.count+"종 · 평균 "+cat.average.toFixed(1)+"/5"}];
 return [];}).sort((a,b)=>b.score-a.score).slice(0,5);
 return {byCategory,byFlavor,picks};
}
