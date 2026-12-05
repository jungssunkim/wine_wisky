import { Header } from "../App";
import { categories } from "../data/categories";
import type { Bottle } from "../types";
export function MyPage({bottles,onBottle,onBackup}:{bottles:Bottle[];onBottle:(b:Bottle)=>void;onBackup:()=>void}){
 const real=bottles.filter(b=>b.entrySource==="manual");
 const owned=real.filter(b=>b.status==="owned");
 const favorites=bottles.filter(b=>b.favorite);
 const counted=owned.reduce((n,b)=>n+(b.quantity??1),0);
 const value=owned.filter(b=>!b.priceIsUnknown).reduce((n,b)=>n+b.price*(b.quantity??1),0);
 const tastings=real.flatMap(b=>b.tastings??[]);
 const flavors=new Map<string,number>();for(const t of tastings)for(const tag of t.flavors)flavors.set(tag,(flavors.get(tag)??0)+1);
 return <main className="page"><Header title="MY 술장" eyebrow="MY COLLECTION"/>
 <section className="detail-section"><h2>컬렉션 요약</h2><div className="stat-grid"><div><span>실제 보유</span><strong>{counted}병</strong></div><div><span>보유 구매가 합계 (추정)</span><strong>₩{value.toLocaleString("ko-KR")}</strong></div><div><span>완병 제품</span><strong>{real.filter(b=>b.status==="finished").length}종</strong></div><div><span>시음 기록</span><strong>{tastings.length}건</strong></div></div><p className="intro-copy">직접 등록한 제품만 집계합니다. 가격이 입력된 보유 제품의 병당 구매가 × 수량이며 누적 지출이나 현재 시세가 아닙니다.</p></section>
 <section className="detail-section"><h2>주류별 보유량</h2><dl className="purchase-details">{categories.map(c=>({label:c.label,n:owned.filter(b=>b.category===c.value).reduce((n,b)=>n+(b.quantity??1),0)})).filter(c=>c.n>0).map(c=><div key={c.label}><dt>{c.label}</dt><dd>{c.n}병</dd></div>)}</dl></section>
 <section className="detail-section"><h2>내가 기록한 향과 맛</h2><div className="chip-row">{[...flavors].sort((a,b)=>b[1]-a[1]).slice(0,10).map(([tag,n])=><span key={tag} className="chip">{tag} · {n}회</span>)}</div>{!flavors.size&&<p className="intro-copy">시음 기록의 향과 맛을 선택하면 표시됩니다.</p>}</section>
 <section className="detail-section"><h2>즐겨찾기</h2>{favorites.map(b=><button className="secondary-button" key={b.id} onClick={()=>onBottle(b)}>{b.name}</button>)}{!favorites.length&&<p className="intro-copy">술 상세에서 즐겨찾기를 추가해 주세요.</p>}</section>
 <button className="camera-button" onClick={onBackup}>백업·복원</button></main>;
}
