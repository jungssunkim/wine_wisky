import {hasCompletionHistory} from "../lib/bottleLifecycle";
import { PurchaseOverview } from "../components/PurchaseOverview";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { useAndroidBack } from "../hooks/useAndroidBack";
import { TastingInsights } from "../components/TastingInsights";
import { ExpiryPanel } from "../components/ExpiryPanel";
import { useState } from "react";
import { Header } from "../App";
import { categories } from "../data/categories";
import type { Bottle } from "../types";
export function MyPage({bottles,onBottle,onBackup,onAddWish,trial=false}:{bottles:Bottle[];onAddWish:(b:Bottle)=>Promise<boolean>;onBottle:(b:Bottle)=>void;onBackup:()=>void;trial?:boolean}){
 const [wishName,setWishName]=useState("");
 const [wishCategory,setWishCategory]=useState<Bottle["category"]>("whisky");
 const [wishError,setWishError]=useState("");
 const [busy,setBusy]=useState(false);
 useUnsavedChanges(!!wishName.trim()||busy);
 useAndroidBack(10,()=>busy);
 const wishes=bottles.filter(b=>b.status==="wishlist");
 const real=bottles.filter(b=>b.entrySource==="manual");
 const owned=real.filter(b=>b.status==="owned");
 const favorites=bottles.filter(b=>b.favorite);
 const counted=owned.reduce((n,b)=>n+(b.quantity??1),0);
 const value=owned.filter(b=>!b.priceIsUnknown).reduce((n,b)=>n+b.price*(b.quantity??1),0);
 const tastings=real.flatMap(b=>b.tastings??[]);
 return <main className="page"><Header title="MY 술장" eyebrow="MY COLLECTION"/>
 <section className="detail-section"><h2>컬렉션 요약</h2><div className="stat-grid"><div><span>{trial?"예시 보유":"실제 보유"}</span><strong>{counted}병</strong></div><div><span>보유 구매가 합계 (추정)</span><strong>₩{value.toLocaleString("ko-KR")}</strong></div><div><span>완병 제품</span><strong>{real.filter(hasCompletionHistory).length}종</strong></div><div><span>시음 기록</span><strong>{tastings.length}건</strong></div></div><p className="intro-copy">{trial?"체험용 가상 기록입니다. 가격과 시음 기록은 실제 내역이 아닙니다.":"직접 등록한 제품만 집계합니다. 가격이 입력된 보유 제품의 병당 구매가 × 수량이며 누적 지출이나 현재 시세가 아닙니다."}</p></section>
 <PurchaseOverview bottles={bottles} onBottle={onBottle}/>
 <section className="detail-section"><h2>주류별 보유량</h2><dl className="purchase-details">{categories.map(c=>({label:c.label,n:owned.filter(b=>b.category===c.value).reduce((n,b)=>n+(b.quantity??1),0)})).filter(c=>c.n>0).map(c=><div key={c.label}><dt>{c.label}</dt><dd>{c.n}병</dd></div>)}</dl></section>
 <TastingInsights trial={trial} bottles={bottles} onBottle={onBottle}/>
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
