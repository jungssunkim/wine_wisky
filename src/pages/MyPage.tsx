import { PurchaseOverview } from "../components/PurchaseOverview";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { useAndroidBack } from "../hooks/useAndroidBack";
import { tasteProfile } from "../lib/preferences";
import { ExpiryPanel } from "../components/ExpiryPanel";
import { useState } from "react";
import { Header } from "../App";
import { categories } from "../data/categories";
import type { Bottle } from "../types";
export function MyPage({bottles,onBottle,onBackup,onAddWish}:{bottles:Bottle[];onAddWish:(b:Bottle)=>Promise<boolean>;onBottle:(b:Bottle)=>void;onBackup:()=>void}){
 const [wishName,setWishName]=useState("");
 const [wishCategory,setWishCategory]=useState<Bottle["category"]>("whisky");
 const [wishError,setWishError]=useState("");
 const [busy,setBusy]=useState(false);
 useUnsavedChanges(!!wishName.trim()||busy);
 useAndroidBack(10,()=>busy);
 const profile=tasteProfile(bottles);
 const wishes=bottles.filter(b=>b.status==="wishlist");
 const real=bottles.filter(b=>b.entrySource==="manual");
 const owned=real.filter(b=>b.status==="owned");
 const favorites=bottles.filter(b=>b.favorite);
 const counted=owned.reduce((n,b)=>n+(b.quantity??1),0);
 const value=owned.filter(b=>!b.priceIsUnknown).reduce((n,b)=>n+b.price*(b.quantity??1),0);
 const tastings=real.flatMap(b=>b.tastings??[]);
 const flavors=new Map<string,number>();for(const t of tastings)for(const tag of t.flavors)flavors.set(tag,(flavors.get(tag)??0)+1);
 return <main className="page"><Header title="MY 술장" eyebrow="MY COLLECTION"/>
 <section className="detail-section"><h2>컬렉션 요약</h2><div className="stat-grid"><div><span>실제 보유</span><strong>{counted}병</strong></div><div><span>보유 구매가 합계 (추정)</span><strong>₩{value.toLocaleString("ko-KR")}</strong></div><div><span>완병 제품</span><strong>{real.filter(b=>b.status==="finished").length}종</strong></div><div><span>시음 기록</span><strong>{tastings.length}건</strong></div></div><p className="intro-copy">직접 등록한 제품만 집계합니다. 가격이 입력된 보유 제품의 병당 구매가 × 수량이며 누적 지출이나 현재 시세가 아닙니다.</p></section>
 <PurchaseOverview bottles={bottles} onBottle={onBottle}/>
 <section className="detail-section"><h2>주류별 보유량</h2><dl className="purchase-details">{categories.map(c=>({label:c.label,n:owned.filter(b=>b.category===c.value).reduce((n,b)=>n+(b.quantity??1),0)})).filter(c=>c.n>0).map(c=><div key={c.label}><dt>{c.label}</dt><dd>{c.n}병</dd></div>)}</dl></section>
 <section className="detail-section"><h2>내가 기록한 향과 맛</h2><div className="chip-row">{[...flavors].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([tag,n])=><span key={tag} className="chip">{tag} · {n}회</span>)}</div>{!flavors.size&&<p className="intro-copy">시음 기록의 향과 맛을 선택하면 표시됩니다.</p>}</section>
 <section className="detail-section"><h2>나의 취향 분석</h2><p className="intro-copy">직접 등록한 시음 평점 기준입니다. 주류 종류별 제품 평균을 집계하며, 평가 수가 적으면 취향을 단정할 수 없어요.</p>{profile.byCategory.length?profile.byCategory.map(c=><p key={c.category}>{categories.find(x=>x.value===c.category)?.label} · 평균 {c.average.toFixed(1)}/5 · {c.count}종</p>):<p>평점을 기록하면 분석이 시작됩니다.</p>}{profile.byFlavor.filter(x=>x.count>=2).slice(0,5).map(x=><p key={x.flavor}>{x.flavor} · 평균 {x.average.toFixed(1)}/5 · {x.count}회 평가</p>)}<h3>취향에 맞는 보유 술</h3>{profile.picks.length?profile.picks.map(({bottle,reason})=><button className="secondary-button" key={bottle.id} onClick={()=>onBottle(bottle)}>{bottle.name} · {reason}</button>):<p>추천할 만큼의 높은 평점 기록이 아직 없어요.</p>}</section>
 <ExpiryPanel bottles={bottles} onBottle={onBottle}/>
 <section className="detail-section"><h2>즐겨찾기</h2>{favorites.map(b=><button className="secondary-button" key={b.id} onClick={()=>onBottle(b)}>{b.name}</button>)}{!favorites.length&&<p className="intro-copy">술 상세에서 즐겨찾기를 추가해 주세요.</p>}</section>
 <section className="detail-section"><h2>구매 예정 위시리스트</h2><p className="intro-copy">보유량이나 페어링에는 포함되지 않습니다. 구매 후 상세에서 실제 정보로 수정해 주세요.</p>
 <form className="confirm-form" onSubmit={async e=>{e.preventDefault();if(busy||!wishName.trim())return;setBusy(true);setWishError("");const cat=categories.find(c=>c.value===wishCategory)!;try{if(await onAddWish({id:crypto.randomUUID(),name:wishName.trim(),shortName:wishName.trim(),brand:"",category:wishCategory,country:"",abv:0,volumeMl:700,price:0,priceIsUnknown:true,status:"wishlist",quantity:0,note:"",pairings:[],shape:cat.shape,tone:cat.tone,entrySource:"manual"}))setWishName("");else setWishError("저장하지 못했어요.");}finally{setBusy(false);}}}>
 <label>구매 예정 제품명<input required maxLength={100} value={wishName} onChange={e=>setWishName(e.target.value)}/></label>
 <label>주류 종류<select value={wishCategory} onChange={e=>setWishCategory(e.target.value as Bottle["category"])}>{categories.map(c=><option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
 <button className="secondary-button" disabled={busy} type="submit">위시리스트 추가</button>{wishError&&<p role="alert">{wishError}</p>}</form>
 {wishes.map(b=><button className="secondary-button" key={b.id} onClick={()=>onBottle(b)}>{b.name} · 구매 예정</button>)}</section>
 <button className="camera-button" onClick={onBackup}>백업·복원</button></main>;
}
