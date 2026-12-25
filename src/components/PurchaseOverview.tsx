import { useState } from "react";
import { categories } from "../data/categories";
import { matchesBottle } from "../lib/collection";
import { purchaseComparison, won } from "../lib/purchaseHistory";
import type { Bottle } from "../types";

export function PurchaseOverview({bottles,onBottle}:{bottles:Bottle[];onBottle:(bottle:Bottle)=>void}) {
 const [category,setCategory] = useState("all");
 const [query,setQuery] = useState("");
 const [expanded,setExpanded] = useState(false);
 const eligible = bottles.filter(b=>b.entrySource==="manual" && b.status!=="wishlist")
   .map(b=>({b, ...purchaseComparison(b)})).filter(p=>p.count>0);
 const results = eligible.filter(({b,past})=>(category==="all"||b.category===category) &&
    (matchesBottle(b,query) || (!!query.trim() && past.some(p=>p.place?.normalize("NFKC").toLowerCase().includes(query.trim().normalize("NFKC").toLowerCase())))))
   .sort((a,b)=>(b.latestDate??"").localeCompare(a.latestDate??"") || a.b.name.localeCompare(b.b.name,"ko"));
 return <section className="detail-section purchase-overview">
   <h2>내 구매가 비교</h2>
   <p className="intro-copy">직접 기록한 병당 가격을 100 ml 기준으로 비교합니다. 현재 판매가나 누적 지출은 아니에요.</p>
   {eligible.length>0 ? <>
     <div className="confirm-form price-filters">
       <label>구매가 검색<input type="search" value={query} placeholder="제품명 · 구매처" onChange={e=>{setQuery(e.target.value);setExpanded(false);}}/></label>
       <label>주류 종류<select value={category} onChange={e=>{setCategory(e.target.value);setExpanded(false);}}><option value="all">전체 주류</option>{categories.filter(c=>eligible.some(p=>p.b.category===c.value)).map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
     </div>
     <p role="status">{results.length}개 제품</p>
     {results.slice(0,expanded?results.length:8).map(p=><button className="price-overview-row" key={p.b.id} onClick={()=>onBottle(p.b)}>
       <strong>{p.b.name}</strong><span>{p.count}건 · {p.latestDate??"구매일 미입력"}</span>
       <span>100 ml당 {won(p.low!)}{p.high!==p.low?" ~ "+won(p.high!):""}</span>
     </button>)}
     {results.length===0 && <p className="intro-copy">조건에 맞는 구매가가 없어요.</p>}
     {results.length>8 && <button className="secondary-button price-add" onClick={()=>setExpanded(!expanded)}>{expanded?"접기":"모든 구매가 보기"}</button>}
   </> : <p className="intro-copy">술 상세에서 구매가나 과거 구매가를 기록해 주세요.</p>}
 </section>;
}
