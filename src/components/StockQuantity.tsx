import {useUnsavedChanges} from "../hooks/useUnsavedChanges";
import {useRef,useState} from "react";
import {addStockQuantity} from "../lib/duplicateBottle";
import type {Bottle} from "../types";

export function StockQuantity({bottle,onUpdate}:{bottle:Bottle;onUpdate:(b:Bottle)=>Promise<boolean>}) {
 const [draft,setDraft]=useState<string>();
 const [mode,setMode]=useState<"add"|"correct">("add");
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState("");
 const lock=useRef(false);
 useUnsavedChanges(draft!==undefined||busy);
 const count=bottle.quantity??1;
 const value=draft!==undefined&&/^\d+$/.test(draft)?Number(draft):NaN;
 const next=mode==="add"?addStockQuantity(bottle,value):bottle.status==="owned"&&Number.isInteger(value)&&value>=1&&value<=999&&value!==count?{...bottle,quantity:value}:undefined;
 return <div className="stock-quantity">
   <p className="intro-copy">현재 {bottle.quantity??1}병 보유 · 잔량은 개봉 중인 한 병 기준이에요.</p>
   {draft===undefined?<><button className="secondary-button price-add" type="button" disabled={(bottle.quantity??1)>=999} onClick={()=>{setMode("add");setDraft("1");setMessage("");}}>같은 제품 수량 추가</button><button className="secondary-button" type="button" onClick={()=>{setMode("correct");setDraft(String(count));setMessage("");}}>보유 수량 정정</button></>:
    <form className="confirm-form" onSubmit={async e=>{e.preventDefault();if(!next||lock.current)return;lock.current=true;setBusy(true);try{if(await onUpdate(next)){setDraft(undefined);setMessage("보유 수량을 "+next.quantity+"병으로 변경했어요.");}else setMessage("저장하지 못했습니다. 기존 수량은 유지됩니다.");}catch{setMessage("저장에 실패했습니다.");}finally{setBusy(false);lock.current=false;}}}>
      <label>{mode==="add"?"추가할 병 수":"정정할 전체 병 수"}<input type="number" min={1} max={mode==="add"?999-count:999} step={1} required value={draft} disabled={busy} onChange={e=>setDraft(e.target.value)}/></label>
      {next&&<p>변경 후 {next.quantity}병 · 개봉 중인 병과 가격·기록은 그대로 유지</p>}
      <button className="camera-button" type="submit" disabled={!next||busy}>{mode==="add"?"수량 추가 저장":"수량 정정 저장"}</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={()=>setDraft(undefined)}>{mode==="add"?"수량 추가 취소":"수량 정정 취소"}</button>
    </form>}
   {message&&<p role="status">{message}</p>}
 </div>;
}
