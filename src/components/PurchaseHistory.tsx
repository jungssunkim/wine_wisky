import { useRef, useState } from "react";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { validPurchasePrice } from "../lib/bottleMetadata";
import { purchaseComparison, pricePer100Ml, won } from "../lib/purchaseHistory";
import type { Bottle, PurchasePriceEntry } from "../types";

const localDate = () => {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
};

export function PurchaseHistory({ bottle, onUpdate }: { bottle: Bottle; onUpdate: (bottle: Bottle) => Promise<boolean> }) {
  const [form,setForm] = useState<{date:string;price:string;volume:string;place:string;id?:string}>();
  const [deleting,setDeleting] = useState<string>();
  const [busy,setBusy] = useState(false);
  const busyRef = useRef(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const { current,past,count,low,high } = purchaseComparison(bottle);
  useUnsavedChanges(!!form || busy);

  async function persist(entries: PurchasePriceEntry[], success: string) {
    if (busyRef.current) return false;
    busyRef.current = true;setBusy(true);setMessage("");setError("");
    try {
      if (!await onUpdate({...bottle,purchaseHistory:entries})) {
        setError("구매가 기록을 저장하지 못했어요. 기존 기록과 입력 내용은 유지됩니다.");return false;
      }
      setMessage(success);return true;
    } catch {
      setError("저장하지 못했어요. 기존 기록과 입력 내용은 유지됩니다.");return false;
    } finally {busyRef.current=false;setBusy(false);}
  }
  async function save() {
    if (!form || busyRef.current) return;
    const entry = {id:form.id??crypto.randomUUID(),date:form.date,price:Number(form.price),volumeMl:Number(form.volume),place:form.place.trim()||undefined};
    if (!form.price.trim() || !form.volume.trim() || !validPurchasePrice(entry)) {setError("날짜, 병당 가격과 용량을 올바르게 입력해 주세요.");return;}
    if (!form.id && past.length >= 100) {setError("제품당 과거 구매가 기록은 최대 100건입니다.");return;}
    const entries = form.id ? (bottle.purchaseHistory??[]).map(p => p.id===form.id?entry:p) : [...(bottle.purchaseHistory??[]),entry];
    if (await persist(entries,"구매가 기록을 저장했어요."))setForm(undefined);
  }
  return <section className="detail-section purchase-history" aria-label="구매가 이력">
    <h2>구매가 이력</h2>
    <p className="intro-copy">내가 구매한 가격을 비교해요. 과거 기록을 추가해도 보유 수량이나 현재 구매가는 변경되지 않습니다.</p>
    {current && <div className="price-record">
      <strong>현재 등록 구매가 · {won(current.price)}</strong>
      <p>{current.volumeMl.toLocaleString("ko-KR")} ml · 100 ml당 {won(pricePer100Ml(current.price,current.volumeMl))}</p>
      <p>{current.date??"날짜 미입력"}{current.place?" · "+current.place:""}</p>
    </div>}
    {count > 1 && <p className="purchase-range">기록상 100 ml당 {won(low!)} ~ {won(high!)}</p>}
    {past.length === 0 && <p className="intro-copy">이전에 구매한 가격을 추가하면 비교할 수 있어요.</p>}
    {past.map(p => <div className="price-record" key={p.id}>
      <strong>{won(p.price)} · {p.volumeMl.toLocaleString("ko-KR")} ml</strong>
      <p>{p.date}{p.place?" · "+p.place:""} · 100 ml당 {won(pricePer100Ml(p.price,p.volumeMl))}</p>
      {deleting === p.id ? <div className="price-actions"><span>이 가격 기록만 삭제할까요?</span>
        <button className="secondary-button" disabled={busy} onClick={async()=>{if(await persist((bottle.purchaseHistory??[]).filter(x=>x.id!==p.id),"가격 기록을 삭제했어요."))setDeleting(undefined);}}>가격 삭제 확인</button>
        <button className="secondary-button" disabled={busy} onClick={()=>setDeleting(undefined)}>취소</button></div> :
        <div className="price-actions"><button className="secondary-button" disabled={busy || !!form || !!deleting} onClick={()=>{setError("");setMessage("");setForm({id:p.id,date:p.date,price:String(p.price),volume:String(p.volumeMl),place:p.place??""});}}>가격 수정</button>
        <button className="secondary-button" disabled={busy || !!form || !!deleting} onClick={()=>setDeleting(p.id)}>가격 삭제</button></div>}
    </div>)}
    {form ? <form className="confirm-form price-form" onSubmit={e=>{e.preventDefault();void save();}}>
      <h3>{form.id?"과거 가격 수정":"과거 가격 추가"}</h3>
      <label>과거 구매일<input type="date" required min="0001-01-01" max="9999-12-31" disabled={busy} value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></label>
      <label>과거 병당 가격 (원)<input type="number" required min={0} max={1000000000} step={1} disabled={busy} value={form.price} onChange={e=>setForm({...form,price:e.target.value})} placeholder="예: 89000"/></label>
      <label>과거 병 용량 (ml)<input type="number" required min={1} max={100000} step={1} disabled={busy} value={form.volume} onChange={e=>setForm({...form,volume:e.target.value})}/></label>
      <label>과거 구매처<input maxLength={100} disabled={busy} value={form.place} onChange={e=>setForm({...form,place:e.target.value})}/></label>
      <button className="camera-button" type="submit" disabled={busy}>과거 구매가 저장</button>
      <button className="secondary-button" type="button" disabled={busy} onClick={()=>{setForm(undefined);setError("");}}>가격 입력 취소</button>
    </form> : <button className="secondary-button price-add" disabled={busy || !!deleting || past.length>=100} onClick={()=>{setMessage("");setError("");setForm({date:localDate(),price:"",volume:String(bottle.volumeMl),place:""});}}>과거 구매가 기록 추가</button>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
