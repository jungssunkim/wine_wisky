import { useState } from "react";
import type { Bottle } from "../types";

export function BottleJournal({ bottle, onUpdate }: { bottle: Bottle; onUpdate: (bottle: Bottle) => boolean }) {
  const [rating, setRating] = useState(bottle.rating === undefined ? "" : String(bottle.rating));
  const [note, setNote] = useState(bottle.tastingNote ?? "");
  const [flavors, setFlavors] = useState<string[]>([]);
  const [serving, setServing] = useState("");
  const [date, setDate] = useState(localDate());
  const flavorOptions = bottle.category === "wine" ? ["과일","꽃","오크","산미","탄닌","미네랄"] : bottle.category === "makgeolli" ? ["쌀","곡물","단맛","산미","탄산","크리미"] : ["과일","바닐라","꿀","오크","스모키","스파이스","곡물","꽃"];
  const [message, setMessage] = useState("");
  const [confirmFinish, setConfirmFinish] = useState(false);
  function saveTasting() {
    if (rating !== "" && (!Number.isFinite(Number(rating)) || Number(rating) < 0 || Number(rating) > 5)) return;
    if ((bottle.tastings?.length ?? 0) >= 200) { setMessage("한 병에 최대 200개의 시음 기록을 저장할 수 있어요."); return; }
    if (!date) { setMessage("시음 날짜를 선택해 주세요."); return; }
    const entry = {id: crypto.randomUUID(), date, rating: rating === "" ? undefined : Number(rating), note: note.trim(), flavors, serving: serving || undefined};
    if (onUpdate({...bottle, rating: entry.rating, tastingNote: entry.note, tastings: [...(bottle.tastings ?? []), entry]})) {
      setMessage("평점과 메모를 저장했어요."); setFlavors([]); setServing("");
    } else setMessage("저장하지 못했어요. 입력 내용은 유지됩니다.");
  }
  function changeStatus() {
    setMessage("");
    const today = new Date();
    const finishedAt = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, "0"), String(today.getDate()).padStart(2, "0")].join(".");
    const finished = bottle.status === "owned";
    if (onUpdate({ ...bottle, status: finished ? "finished" : "owned", finishedAt: finished ? finishedAt : undefined, remainingMl: finished ? 0 : undefined, rating: rating === "" ? undefined : Number(rating), tastingNote: note.trim() })) {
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
    </form>
    {!!bottle.tastings?.length && <section><h3>지난 시음 기록 ({bottle.tastings.length})</h3>{[...bottle.tastings].reverse().map(t => <div className="detail-section" key={t.id}><strong>{t.date} {t.rating === undefined ? "" : "★ " + t.rating}</strong><p>{t.flavors.join(" · ")} {t.serving}</p><p>{t.note}</p></div>)}</section>}
    <div className="status-actions">
      {bottle.status === "finished" ? <button className="secondary-button" onClick={changeStatus}>보유 술장으로 되돌리기</button>
        : confirmFinish ? <div className="finish-confirm"><p>이 병을 다 마셨나요? 빈 병 기록에 남기고 페어링 추천에서는 제외합니다.</p><button className="camera-button" onClick={changeStatus}>네, 다 마셨어요</button><button className="secondary-button" onClick={() => setConfirmFinish(false)}>취소</button></div>
        : <button className="secondary-button" onClick={() => setConfirmFinish(true)}>다 마신 술로 기록</button>}
    </div>
    <p className="journal-message" role="status">{message}</p>
  </section>;
}

function localDate() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth()+1).padStart(2,"0"), String(d.getDate()).padStart(2,"0")].join("-");
}
