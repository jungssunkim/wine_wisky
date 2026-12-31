import { useRef, useState } from "react";
import type { Bottle } from "../types";
import { completeOneBottle, openNextBottle } from "../lib/bottleLifecycle";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";

export function BottleLifecycle({bottle,onUpdate}:{bottle:Bottle;onUpdate:(b:Bottle)=>Promise<boolean>}) {
  const [preview,setPreview]=useState<{source:Bottle;next:Bottle;kind:"finish"|"open"}>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const lock=useRef(false);
  useUnsavedChanges(!!preview||busy);
  const count=bottle.quantity??1;
  const history=bottle.completionHistory??[];
  const owned=bottle.status==="owned";
  const nextOpen=openNextBottle(bottle);
  function prepare(kind:"finish"|"open") {
    if(lock.current)return;
    const next=kind==="finish"?completeOneBottle(bottle,crypto.randomUUID()):openNextBottle(bottle);
    setMessage(next?"":"현재 재고 또는 개봉일을 확인해 주세요.");
    if(next)setPreview({source:bottle,next,kind});
  }
  return <section className="detail-section" aria-label="병별 재고 관리">
    <h2>병별 재고 관리</h2>
    {owned&&<p className="intro-copy">현재 {count}병 보유 · 잔량은 현재 관리 중인 한 병 기준입니다. 한 병을 완병 처리한 뒤 다음 병을 개봉할 수 있어요.</p>}
    {owned&&!preview&&<div className="chip-row">
      <button className="secondary-button" type="button" disabled={count<1||history.length>=999} onClick={()=>prepare("finish")}>현재 병 1병 완병 처리</button>
      {nextOpen&&<button className="secondary-button" type="button" onClick={()=>prepare("open")}>새 병 개봉 기록</button>}
    </div>}
    {owned&&history.length>=999&&<p className="backup-help">완병 기록 한도에 도달했습니다. 백업 후 기록을 확인해 주세요.</p>}
    {preview&&<div className="confirm-form">
      <h3>{preview.kind==="finish"?"완병 처리 확인":"새 병 개봉 확인"}</h3>
      {preview.kind==="finish"?<p>보유 {count}병 → {preview.next.quantity}병. {preview.next.status==="finished"?"마지막 병을 비워낸 기록으로 이동합니다.":"다음 병의 개봉일과 잔량은 미기록 상태로 시작합니다."} 기존 구매·시음 기록은 유지됩니다.</p>:<p>현재 병의 개봉일을 오늘로 기록하고 전체 용량 {bottle.volumeMl} ml를 잔량으로 설정합니다. 실제로 새 병을 개봉한 경우에만 이용해 주세요.</p>}
      {preview.kind==="finish"&&bottle.remainingMl!==0&&<p className="backup-help">현재 잔량이 {bottle.remainingMl===undefined?"미기록":bottle.remainingMl+" ml"}입니다. 실제로 다 마신 병인지 확인해 주세요.</p>}
      {preview.source!==bottle&&<p role="alert">술 정보가 변경됐어요. 취소한 뒤 다시 확인해 주세요.</p>}
      <button className="camera-button" type="button" disabled={busy||preview.source!==bottle} onClick={async()=>{
        if(lock.current||preview.source!==bottle)return;
        lock.current=true;setBusy(true);setMessage("");
        try {
          if(await onUpdate(preview.next)){setPreview(undefined);setMessage(preview.kind==="finish"?"한 병 완병 기록을 저장했어요.":"개봉 기록을 저장했어요.");}
          else setMessage("저장하지 못했어요. 기존 기록은 유지됩니다.");
        }catch{setMessage("저장하지 못했어요. 기존 기록은 유지됩니다.");}
        finally{lock.current=false;setBusy(false);}
      }}>{preview.kind==="finish"?"확인하고 1병 완병 처리":"확인하고 개봉 기록"}</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={()=>{setPreview(undefined);setMessage("");}}>병별 관리 취소</button>
    </div>}
    {message&&<p role="status">{message}</p>}
    {history.length>0&&<><h3>완병 이력 · {history.length}병</h3>
      {[...history].reverse().map(c=><div key={c.id} className="price-overview-row"><strong>{c.date} · {c.volumeMl} ml 병</strong><span>개봉일 {c.openedAt??"미기록"}</span></div>)}</>}
  </section>;
}
