import { useAndroidBack } from "../hooks/useAndroidBack";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { useState, useRef } from "react";
import type { Bottle } from "../types";

export function BottleJournal({ bottle, onUpdate }: { bottle: Bottle; onUpdate: (bottle: Bottle) => Promise<boolean> }) {
  const [rating, setRating] = useState(bottle.rating === undefined ? "" : String(bottle.rating));
  const [note, setNote] = useState(bottle.tastingNote ?? "");
  const [flavors, setFlavors] = useState<string[]>([]);
  const [serving, setServing] = useState("");
  const [date, setDate] = useState(localDate());
  const flavorOptions = bottle.category === "wine" ? ["과일","꽃","오크","산미","탄닌","미네랄"] : bottle.category === "makgeolli" ? ["쌀","곡물","단맛","산미","탄산","크리미"] : ["과일","바닐라","꿀","오크","스모키","스파이스","곡물","꽃"];
  const [message, setMessage] = useState("");
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [editId,setEditId]=useState<string>();
  const [deleteId,setDeleteId]=useState<string>();
  const baseline=useRef(JSON.stringify([rating,note,flavors,serving,date]));
  const draftKey=JSON.stringify([rating,note,flavors,serving,date]);
  useUnsavedChanges(draftKey!==baseline.current || !!editId);
  useAndroidBack(30,()=>{
    if(deleteId){setDeleteId(undefined);return true;}
    if(confirmFinish){setConfirmFinish(false);return true;}
    return false;
  });
  function resetDraft() {
    const today=localDate();
    setRating("");setNote("");setFlavors([]);setServing("");setDate(today);setEditId(undefined);
    baseline.current=JSON.stringify(["","",[],"",today]);
  }
  async function saveTasting() {
    if (rating !== "" && (!Number.isFinite(Number(rating)) || Number(rating) < 0 || Number(rating) > 5)) return;
    if (!editId && (bottle.tastings?.length ?? 0) >= 200) { setMessage("한 병에 최대 200개의 시음 기록을 저장할 수 있어요."); return; }
    if (!date) { setMessage("시음 날짜를 선택해 주세요."); return; }
    if (!rating && !note.trim() && !flavors.length && !serving) {setMessage("평점이나 시음 내용을 입력해 주세요.");return;}
    const entry = {id: editId ?? crypto.randomUUID(), date, rating: rating === "" ? undefined : Number(rating), note: note.trim(), flavors, serving: serving || undefined};
    const tastings=editId ? (bottle.tastings??[]).map(t=>t.id===editId?entry:t) : [...(bottle.tastings??[]),entry];
    const latest=tastings[tastings.length-1];
    if (await onUpdate({...bottle,rating:latest.rating,tastingNote:latest.note,tastings})) {
      setMessage("평점과 메모를 저장했어요."); resetDraft();
    } else setMessage("저장하지 못했어요. 입력 내용은 유지됩니다.");
  }
  async function changeStatus() {
    // A finish/restore action must not silently discard an unsaved tasting draft.
    const hasDraft = draftKey !== baseline.current || !!editId;
    if (hasDraft && rating !== "" && (!Number.isFinite(Number(rating)) || Number(rating) < 0 || Number(rating) > 5)) {
      setMessage("평점은 0~5 사이로 입력해 주세요."); return;
    }
    if (hasDraft && !date) { setMessage("시음 날짜를 선택해 주세요."); return; }
    if (hasDraft && !editId && (bottle.tastings?.length ?? 0) >= 200) {
      setMessage("한 병에 최대 200개의 시음 기록을 저장할 수 있어요."); return;
    }
    const entry = hasDraft && (rating !== "" || note.trim() || flavors.length || serving)
      ? { id: editId ?? crypto.randomUUID(), date, rating: rating === "" ? undefined : Number(rating), note: note.trim(), flavors, serving: serving || undefined }
      : undefined;
    const tastings = entry
      ? editId ? (bottle.tastings ?? []).map(t => t.id === editId ? entry : t) : [...(bottle.tastings ?? []), entry]
      : bottle.tastings;
    const latest = tastings?.[tastings.length - 1];
    const updated = entry ? { ...bottle, tastings, rating: latest?.rating, tastingNote: latest?.note } : bottle;
    setMessage("");
    const today = new Date();
    const finishedAt = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join(".");
    const finished = bottle.status === "owned";
    if(finished&&(bottle.quantity??1)>1){if(await onUpdate({...updated,quantity:(bottle.quantity??1)-1,remainingMl:undefined,openedAt:undefined})){if(hasDraft)resetDraft();setConfirmFinish(false);setMessage("한 병을 차감했어요. 남은 병은 술장에 유지됩니다.");}return;}
    if (await onUpdate({ ...updated, status: finished ? "finished" : "owned", finishedAt: finished ? finishedAt : undefined, remainingMl: finished ? 0 : undefined, quantity:finished?0:1 })) {
      if(hasDraft)resetDraft();
      setConfirmFinish(false);
      setMessage(finished ? "빈 병 기록에 남겼어요." : "보유 술장으로 되돌렸어요.");
    }
  }
  return <section className="detail-section journal">
    <span className="eyebrow">MY TASTING JOURNAL</span>
    <h2>나의 시음 기록</h2>
    <form className="confirm-form" onSubmit={e => {
      e.preventDefault();
      setMessage("");
      saveTasting();
    }}>
      <label>내 평점 (0~5)<input type="number" min="0" max="5" step="0.1" value={rating} onChange={e => { setRating(e.target.value); setMessage(""); }} placeholder="아직 평가하지 않았어요" /></label>
      <label>시음 메모<textarea maxLength={2000} rows={4} value={note} onChange={e => { setNote(e.target.value); setMessage(""); }} placeholder="기억하고 싶은 향과 맛, 함께한 음식을 남겨보세요." /></label>
      <label>시음 날짜<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
      <div className="chip-row" aria-label="향과 맛">{flavorOptions.map(v => <button type="button" key={v} className="food-chip" aria-pressed={flavors.includes(v)} onClick={() => setFlavors(old => old.includes(v) ? old.filter(x => x !== v) : [...old,v])}>{v}</button>)}</div>
      <label>음용 방식<select value={serving} onChange={e => setServing(e.target.value)}><option value="">미입력</option>{["스트레이트","온더록스","하이볼","물 첨가","칵테일","기타"].map(v => <option key={v}>{v}</option>)}</select></label>
      <button className="camera-button" type="submit">시음 기록 저장</button>
      <button type="button" className="secondary-button" onClick={resetDraft}>입력 초기화</button>
    </form>
    {!!bottle.tastings?.length && <section><h3>지난 시음 기록 ({bottle.tastings.length})</h3>{[...bottle.tastings].reverse().map(t => <div className="detail-section" key={t.id}><strong>{t.date} {t.rating === undefined ? "" : "★ " + t.rating}</strong><p>{t.flavors.join(" · ")} {t.serving}</p><p>{t.note}</p><button className="secondary-button" onClick={()=>{if(draftKey!==baseline.current&&!window.confirm("작성 중인 내용을 버릴까요?"))return;setEditId(t.id);setRating(t.rating===undefined?"":String(t.rating));setNote(t.note);setFlavors(t.flavors);setServing(t.serving??"");setDate(t.date);baseline.current=JSON.stringify([t.rating===undefined?"":String(t.rating),t.note,t.flavors,t.serving??"",t.date]);}}>시음 수정</button><button className="secondary-button" onClick={()=>setDeleteId(t.id)}>시음 삭제</button>{deleteId===t.id&&<div><p>이 시음 기록만 삭제할까요?</p><button className="secondary-button" onClick={async()=>{const tastings=(bottle.tastings??[]).filter(x=>x.id!==t.id);const latest=tastings[tastings.length-1];if(await onUpdate({...bottle,tastings,rating:latest?.rating,tastingNote:latest?.note})){setDeleteId(undefined);if(editId===t.id)resetDraft();}}}>시음 삭제 확인</button><button className="secondary-button" onClick={()=>setDeleteId(undefined)}>취소</button></div>}</div>)}</section>}
    <div className="status-actions">
      {bottle.status === "finished" ? <button className="secondary-button" onClick={changeStatus}>보유 술장으로 되돌리기</button>
        : confirmFinish ? <div className="finish-confirm"><p>한 병을 다 마셨나요? 보유 수량을 차감하며 마지막 병이면 완병 기록으로 이동합니다.</p><button className="camera-button" onClick={changeStatus}>네, 다 마셨어요</button><button className="secondary-button" onClick={() => setConfirmFinish(false)}>취소</button></div>
        : <button className="secondary-button" onClick={() => setConfirmFinish(true)}>다 마신 술로 기록</button>}
    </div>
    <p className="journal-message" role="status">{message}</p>
  </section>;
}

function localDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
