import { useMemo, useState } from "react";
import { categories } from "../data/categories";
import { analyzeTastings, type TastingPeriod } from "../lib/tastingInsights";
import type { Bottle } from "../types";

export function TastingInsights({bottles,onBottle,trial=false}:{bottles:Bottle[];onBottle:(b:Bottle)=>void;trial?:boolean}) {
  const [period,setPeriod]=useState<TastingPeriod>("all");
  const [category,setCategory]=useState("all");
  const stats=useMemo(()=>analyzeTastings(bottles,period,category),[bottles,period,category]);
  const label=(key:string)=>categories.find(c=>c.value===key)?.label??key;
  return <section className="detail-section tasting-insights">
    <h2>나의 취향 분석</h2>
    <div className="inventory-view-toggle" role="group" aria-label="시음 통계 기간">
      {([["all","전체"],["30","최근 30일"],["90","최근 90일"]] as const).map(([id,name])=><button key={id} type="button" aria-pressed={period===id} onClick={()=>setPeriod(id)}>{name}</button>)}
    </div>
    <label className="inventory-filter">시음 주류 종류<select value={category} onChange={e=>setCategory(e.target.value)}>
      <option value="all">전체 주류</option>{categories.filter(c=>bottles.some(b=>b.entrySource==="manual"&&b.status!=="wishlist"&&b.category===c.value)).map(c=><option value={c.value} key={c.value}>{c.label}</option>)}
    </select></label>
    <div className="stat-grid"><div><span>시음 기록</span><strong>{stats.sessions}건</strong></div><div><span>평점 기록</span><strong>{stats.ratedSessions}건</strong></div><div><span>평가 제품</span><strong>{stats.ratedProducts}종</strong></div><div><span>제품 평균 평점</span><strong>{stats.average===undefined?"—":stats.average.toFixed(1)+"/5"}</strong></div></div>
    <p className="intro-copy">{trial?"가상의 시음 기록으로 분석을 체험합니다. 구매 예정 제품은 제외됩니다.":"예시와 구매 예정 제품은 제외해요."} 동일 병의 시음 평균을 먼저 계산해 제품마다 같은 비중을 적용합니다. 날짜 없는 기존 평점은 전체 기간에만 포함됩니다.</p>
    <h3>주류별 평균</h3>
    {stats.byCategory.length?stats.byCategory.map(c=><div className="taste-stat" key={c.category}><div><strong>{label(c.category)}</strong><span>{c.average.toFixed(1)}/5 · {c.count}종</span></div><progress value={c.average} max={5}/>{c.count<2&&<small>표본 적음</small>}</div>):<p>평점을 기록하면 분석이 시작됩니다.</p>}
    <h3>내가 기록한 향과 맛</h3>
    {stats.flavors.length?stats.flavors.slice(0,8).map(f=><div className="taste-stat" key={f.tag}><div><strong>{f.tag}</strong><span>{f.sessions}회</span></div><small>{f.average===undefined?"평점 없음":"평균 "+f.average.toFixed(1)+"/5 · "+f.ratedProducts+"종 평가"+(f.ratedProducts<2?" · 표본 적음":"")}</small></div>):<p>시음 기록에 향과 맛을 선택해 주세요.</p>}
    <h3>높게 평가한 제품</h3>
    {stats.top.length?stats.top.map(p=><button className="price-overview-row" key={p.bottle.id} onClick={()=>onBottle(p.bottle)}><strong>{p.bottle.name}</strong><span>평균 {p.average.toFixed(1)}/5 · {p.ratings}회 평가</span></button>):<p>아직 평가한 제품이 없어요.</p>}
    <h3>최근 시음 기록</h3>
    {stats.recent.length?stats.recent.map(({bottle,tasting})=><button className="price-overview-row" key={bottle.id+":"+tasting.id} onClick={()=>onBottle(bottle)}><strong>{bottle.name}</strong><span>{tasting.date}{tasting.rating!==undefined?" · ★ "+tasting.rating:""}</span>{tasting.note&&<span className="tasting-note-preview">{tasting.note}</span>}</button>):<p>선택한 기간의 시음 기록이 없습니다.</p>}
    <h3>취향에 맞는 보유 술</h3>
    <p className="intro-copy">전체 기간의 개인 평점과 주류별 평가를 참고하며 현재 보유한 제품만 표시합니다.</p>
    {stats.picks.length?stats.picks.map(({bottle,reason})=><button className="price-overview-row" key={bottle.id} onClick={()=>onBottle(bottle)}><strong>{bottle.name}</strong><span>{reason}</span></button>):<p>추천할 만큼의 높은 평점 기록이 아직 없어요.</p>}
  </section>;
}
