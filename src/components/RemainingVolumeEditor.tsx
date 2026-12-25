import { useState, useRef } from "react";
import { useUnsavedChanges } from "../hooks/useUnsavedChanges";
import type { Bottle } from "../types";

/** A measured remaining amount is distinct from a guessed consumption amount. */
export function RemainingVolumeEditor({ bottle, disabled, onUpdate }: { bottle: Bottle; disabled: boolean; onUpdate: (b: Bottle) => Promise<boolean> }) {
  const [expanded, setExpanded] = useState(false);
  const [remaining, setRemaining] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  useUnsavedChanges(expanded && (remaining !== (bottle.remainingMl === undefined ? "" : String(bottle.remainingMl)) || busy));
  const valid = /^\d+$/.test(remaining) && Number.isSafeInteger(Number(remaining)) && Number(remaining) >= 0 && Number(remaining) <= bottle.volumeMl;
  if (!expanded) return <button className="secondary-button" disabled={disabled} onClick={() => { setRemaining(bottle.remainingMl === undefined ? "" : String(bottle.remainingMl)); setExpanded(true); setMessage(""); }}>실제 잔량 직접 기록</button>;
  return <form className="confirm-form remaining-editor" onSubmit={async e => {
    e.preventDefault();
    if (disabled || lock.current || !valid) return;
    lock.current = true; setBusy(true); setMessage("");
    try {
      // Preserve the registered opening date, or leave it unknown rather than inventing one.
      const saved = await onUpdate({ ...bottle, remainingMl: Number(remaining) });
      if (saved) { setExpanded(false); setMessage(""); }
      else setMessage("저장하지 못했어요. 작성한 잔량은 유지됩니다.");
    } catch { setMessage("저장하지 못했어요. 작성한 잔량은 유지됩니다."); }
    finally { setBusy(false); lock.current = false; }
  }}>
    <label>현재 병에 남은 양 (ml)<input type="number" min="0" max={bottle.volumeMl} step="1" inputMode="numeric" required value={remaining} disabled={busy || disabled} onChange={e => { setRemaining(e.target.value); setMessage(""); }} placeholder={"0~" + bottle.volumeMl} /></label>
    <p className="intro-copy">보유 수량 전체가 아닌 현재 병의 잔량입니다. 0 ml로 저장해도 자동으로 완병 처리하지 않습니다.</p>
    <button className="secondary-button" type="submit" disabled={busy || disabled || !valid}>잔량 저장</button>
    <button className="secondary-button" type="button" disabled={busy} onClick={() => {setExpanded(false);setMessage("");}}>취소</button>
    {message && <p role="alert" className="form-error">{message}</p>}
  </form>;
}
