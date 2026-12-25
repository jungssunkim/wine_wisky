import { useEffect, useRef } from "react";
import { mergeAdditionalPurchase } from "../lib/duplicateBottle";
import type { Bottle } from "../types";

export type DuplicateChoice = {kind:"merge";id:string}|{kind:"separate"}|{kind:"cancel"};

export function DuplicateReview({incoming,matches,onChoice}:{incoming:Bottle;matches:Bottle[];onChoice:(choice:DuplicateChoice)=>void}) {
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();return()=>{if(d?.open)d.close();};},[]);
 return <dialog className="duplicate-dialog" ref={ref} aria-labelledby="duplicate-title" onCancel={e=>{e.preventDefault();onChoice({kind:"cancel"});}}>
   <h2 id="duplicate-title">이미 기록한 제품이 있어요</h2>
   <p>{incoming.name} · {incoming.volumeMl} ml · {incoming.abv}% · 새로 {incoming.quantity??1}병</p>
   <p className="intro-copy">동일 제품이라면 기존 수량을 늘릴 수 있어요. 라벨이나 빈티지가 다르면 별도로 등록하세요.</p>
   {matches.map(b=>{
     const merged=mergeAdditionalPurchase(b,incoming);
     const status=b.status==="owned"?"보유 "+(b.quantity??1)+"병":b.status==="finished"?"완병 기록":"구매 예정";
     return <div className="duplicate-match" key={b.id}>
       <strong>{b.name}</strong><p>{status} · {b.volumeMl} ml · {b.abv}%</p>
       {merged ? <button type="button" className="camera-button" onClick={()=>onChoice({kind:"merge",id:b.id})}>기존 {b.quantity??1}병 → {merged.quantity}병으로 추가</button>:
         <p className="backup-help">기존 기록은 그대로 보존합니다. 수량 한도·개봉 상태·과거 가격 기록 한도에 따라 별도 등록이 필요할 수 있어요.</p>}
     </div>;
   })}
   <p className="backup-help">수량 추가는 기존 사진, 시음 기록, 개봉일·잔량, 현재 구매가를 유지합니다. 신규 구매일과 가격이 모두 입력되면 과거 구매가 이력으로 저장하고, 새 사진이나 기타 메모는 합치지 않습니다. 모두 보관하려면 별도 등록하세요.</p>
   <button type="button" className="secondary-button" onClick={()=>onChoice({kind:"separate"})}>새로운 병으로 별도 등록</button>
   <button type="button" className="secondary-button" onClick={()=>onChoice({kind:"cancel"})}>등록 계속 수정</button>
 </dialog>;
}
