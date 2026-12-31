import { readNativeMigrationOriginal, applyNativePhotoCleanup } from "../lib/nativeStore";
import { StorageHealthPanel } from "../components/StorageHealthPanel";
import { useAndroidBack } from "../hooks/useAndroidBack";
import { shareBackup, shareUnreadableRecovery } from "../lib/nativeBridge";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Download, Upload } from "lucide-react";
import type { Bottle } from "../types";
import packagedTestBackup from "../data/packagedTestBackup.json";
import { getPackagedTestRecords } from "../lib/packagedTestRecords";
import { downloadText, serializeBackup, parseBackup, inspectBackup, mergeBottles, MAX_BACKUP_BYTES, MAX_BACKUP_BOTTLES } from "../lib/cabinetData";

export function BackupPage({ bottles, blocked, originalData, recoveryBottles, onRestore, onRemovePackagedTestRecords, onMigratePhotos, onBack }: {
  bottles: Bottle[]; blocked: boolean; originalData?: string | null; recoveryBottles?: Bottle[];
  onRestore: (incoming: Bottle[], mode: "merge" | "replace") => Promise<boolean>; onRemovePackagedTestRecords: (expected: Bottle[]) => Promise<boolean>; onMigratePhotos: () => Promise<number>; onBack: () => void;
}) {
  const [pending, setPending] = useState<{ bottles: Bottle[]; filename: string; builtIn?: boolean } | null>(null);
  const [testCleanup, setTestCleanup] = useState<Bottle[] | null>(null);
  const [testCleanupAccepted, setTestCleanupAccepted] = useState(false);
  const testRecords = useMemo(() => getPackagedTestRecords(bottles), [bottles]);
  const [mode, setMode] = useState<"merge" | "replace">(blocked ? "replace" : "merge");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  const importInFlight = useRef(false);
  const restoreInFlight = useRef(false);
  const exportInFlight = useRef(false);
  useEffect(() => () => { request.current += 1; }, []);
  function handleBack() {
    if (busy || importInFlight.current || restoreInFlight.current || exportInFlight.current) return true;
    if (testCleanup) { setTestCleanup(null); setTestCleanupAccepted(false); }
    else if (pending) { setPending(null); setConfirmed(false); setError(""); }
    else onBack();
    return true;
  }
  useAndroidBack(10, handleBack);
  const existingIds = new Set(bottles.map(b => b.id));
  const additions = pending?.bottles.filter(b => !existingIds.has(b.id)).length ?? 0;
  const duplicates = (pending?.bottles.length ?? 0) - additions;
  const tooMany = mode === "merge" && bottles.length + additions > MAX_BACKUP_BOTTLES;
  const afterRestore = useMemo(() => {
    if (!pending) return [];
    return mode === "merge" ? mergeBottles(bottles, pending.bottles) : pending.bottles;
  },[bottles,pending,mode]);
  const restoreCheck = useMemo(() => pending && !tooMany ? inspectBackup(afterRestore) : undefined,[pending,tooMany,afterRestore]);
  const restoreInvalid = restoreCheck?.ready === false;
  const afterOwned = afterRestore.filter(b => b.status === "owned").length;
  const afterWishlist = afterRestore.filter(b => b.status === "wishlist").length;
  const afterFinished = afterRestore.filter(b => b.status === "finished").length;
  // Count every preserved image, including rear/original photos, in the import preview.
  const pendingPhotos = pending?.bottles.reduce((count, bottle) => count + Number(!!bottle.bottleImageUrl) + Number(!!bottle.originalBottleImageUrl), 0) ?? 0;
  const pendingStatuses = pending?.bottles.reduce((counts, bottle) => { counts[bottle.status] = (counts[bottle.status] ?? 0) + 1; return counts; }, {} as Record<string, number>) ?? {};
  const statusLabel = (status: Bottle["status"]) => status === "owned" ? "보유" : status === "finished" ? "완병" : status === "wishlist" ? "위시리스트" : status;
  async function chooseFile(file?: File, builtIn = false) {
    if (builtIn && (blocked || bottles.length !== 0)) return;
    if (!file || importInFlight.current || restoreInFlight.current || exportInFlight.current) return;
    importInFlight.current = true;
    const token = ++request.current;
    setTestCleanup(null); setTestCleanupAccepted(false);
    setPending(null); setConfirmed(false); setError(""); setMessage(""); setBusy(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error("20MB 이하의 백업 파일을 선택해 주세요.");
      const parsed = parseBackup(await file.text());
      if (request.current === token) { setPending({ bottles: parsed, filename: file.name, builtIn }); setMode(builtIn ? "merge" : blocked ? "replace" : "merge"); }
    } catch (e) {
      if (request.current === token) setError(e instanceof Error ? e.message : "파일을 읽지 못했어요.");
    } finally {
      importInFlight.current = false;
      if (request.current === token) setBusy(false);
    }
  }
  async function exportData() {
    if (importInFlight.current || exportInFlight.current || restoreInFlight.current) return;
    exportInFlight.current = true;
    setBusy(true);
    setError(""); setMessage("");
    try {
      const date = new Date().toISOString().slice(0, 10);
      const name="wine-wisky-backup-"+date+".json";const data=serializeBackup(bottles);
      if(await shareBackup(name,data))setMessage("공유 메뉴에서 백업 파일을 외부에 보관해 주세요.");else{downloadText(name,data);setMessage("백업 파일 다운로드를 요청했어요. 다운로드 폴더에서 확인해 주세요.");}
    } catch (e) { setError(e instanceof Error ? e.message : "백업 파일을 만들지 못했어요."); }
    finally { exportInFlight.current = false; setBusy(false); }
  }
  return <main className="page backup-page">
    <header className="topbar"><div><span className="eyebrow">KEEP YOUR COLLECTION</span><h1>백업·복원</h1></div><button className="icon-button" aria-label="술장으로 돌아가기" disabled={busy} onClick={handleBack}><ChevronLeft /></button></header>
    <p className="intro-copy">사진, 평점, 시음 메모와 빈 병 기록을 하나의 파일에 담아요. 다른 기기에서도 이 파일로 술장을 옮길 수 있어요.</p>
    <section className="backup-section">
      <h2>내 술장 보관하기</h2>
      <p>{blocked ? "현재 표시된 예시 술장은 백업하지 않습니다." : "현재 " + bottles.length + "병 · 보유 " + bottles.filter(b => b.status === "owned").length + "병 · 기록 " + bottles.filter(b => b.status === "finished").length + "병"}</p>
      <button className="camera-button" disabled={blocked || busy} onClick={exportData}><Download size={18} />백업 파일 저장</button>
      {blocked && recoveryBottles && <button className="secondary-button" disabled={busy} onClick={async()=>{if(importInFlight.current || exportInFlight.current || restoreInFlight.current)return;exportInFlight.current=true;setBusy(true);setError("");setMessage("");try{const data=serializeBackup(recoveryBottles);const name="wine-wisky-previous-snapshot.json";if(await shareBackup(name,data))setMessage("직전 정상 저장본을 공유 메뉴에서 외부에 보관해 주세요.");else{downloadText(name,data);setMessage("직전 정상 저장본 다운로드를 요청했어요.");}}catch(e){setError(e instanceof Error?e.message:"이전 저장본을 내보내지 못했어요.");}finally{exportInFlight.current=false;setBusy(false);}}}>직전 정상 저장본 내보내기 ({recoveryBottles.length}병)</button>}
      {blocked && typeof originalData === "string" && <button className="secondary-button" disabled={busy} onClick={async () => {
        if(importInFlight.current || exportInFlight.current || restoreInFlight.current)return;exportInFlight.current=true;setBusy(true);setError("");setMessage("");
        try { if(await shareUnreadableRecovery(originalData)){setMessage("공유 메뉴에서 원본 파일을 보관해 주세요.");return;} downloadText("wine-wisky-unreadable-original.txt", originalData); setMessage("원본 파일 다운로드를 요청했어요. 정상 백업 파일은 아닙니다."); }
        catch { setError("원본 파일을 내려받지 못했어요."); }
        finally {exportInFlight.current=false;setBusy(false);}
      }}>읽지 못한 원본 파일 저장</button>}
      {blocked && recoveryBottles && <p className="backup-help">이전 저장본은 확인용으로만 내보냅니다. 손상된 최신 데이터는 자동 교체하거나 삭제하지 않습니다.</p>}
      <p className="backup-help">파일에는 내 사진과 메모가 포함돼요. 브라우저 데이터를 지우기 전에 파일을 보관해 주세요. 자동 동기화는 아닙니다.</p>
    </section>
    {!blocked && testRecords.length > 0 && <section className="backup-section">
      <h2>테스트 데이터 정리</h2>
      <p>내장 테스트 데이터 {testRecords.length}종을 확인했습니다. 등록한 실제 술은 유지되며, 이름 또는 브랜드를 변경한 테스트 기록은 제외됩니다.</p>
      {!testCleanup && <button className="secondary-button" disabled={busy || !!pending} onClick={() => { setTestCleanup(bottles); setTestCleanupAccepted(false); setError(""); setMessage(""); }}>테스트 데이터 정리 미리보기</button>}
      {testCleanup && <div className="backup-preview">
        <h3>삭제 대상 {getPackagedTestRecords(testCleanup).length}종</h3>
        <p>아래 제품의 수량, 시음·구매 기록 및 사진 연결을 삭제합니다. 필요한 기록은 먼저 백업하세요. 저장된 실제 사진 파일을 직접 삭제하지 않습니다.</p>
        <ul>{getPackagedTestRecords(testCleanup).map(b => <li key={b.id}>{b.name}</li>)}</ul>
        <p>유지할 제품: {testCleanup.length - getPackagedTestRecords(testCleanup).length}종</p>
        <label className="restore-confirm"><input type="checkbox" disabled={busy || testCleanup !== bottles} checked={testCleanupAccepted} onChange={e => setTestCleanupAccepted(e.target.checked)} /><span>위 테스트 기록만 삭제하는 것을 확인했습니다</span></label>
        {testCleanup !== bottles && <p role="alert">술장이 변경됐습니다. 미리보기를 취소하고 다시 확인해 주세요.</p>}
        <button className="secondary-button" disabled={busy || !!pending || !testCleanupAccepted || testCleanup !== bottles} onClick={async () => {
          if (blocked || busy || pending || !testCleanupAccepted || testCleanup !== bottles || importInFlight.current || restoreInFlight.current || exportInFlight.current) return;
          restoreInFlight.current = true; request.current += 1; setBusy(true); setError(""); setMessage("");
          try {
            if (!await onRemovePackagedTestRecords(testCleanup)) { setError("테스트 기록을 정리하지 못했어요. 기존 술장은 유지됩니다."); return; }
            setMessage("테스트 데이터 " + getPackagedTestRecords(testCleanup).length + "종을 정리했어요.");
            setTestCleanup(null); setTestCleanupAccepted(false);
          } catch (e) { setError(e instanceof Error ? e.message : "테스트 기록 정리 중 오류가 발생했어요."); }
          finally { restoreInFlight.current = false; setBusy(false); }
        }}>확인한 테스트 데이터 삭제</button>
        <button className="secondary-button" disabled={busy} onClick={() => { setTestCleanup(null); setTestCleanupAccepted(false); }}>정리 취소</button>
      </div>}
    </section>}
    <StorageHealthPanel bottles={bottles} blocked={blocked} disabled={busy}
      onMigrate={async () => {
        if (importInFlight.current || exportInFlight.current || restoreInFlight.current) throw new Error("다른 작업이 진행 중입니다.");
        restoreInFlight.current = true; setBusy(true);
        try { return await onMigratePhotos(); }
        finally { restoreInFlight.current = false; setBusy(false); }
      }}
      onCleanup={async (plan) => {
        if (blocked || importInFlight.current || exportInFlight.current || restoreInFlight.current) throw new Error("다른 작업이 진행 중입니다.");
        restoreInFlight.current = true; setBusy(true);
        try { return await applyNativePhotoCleanup(plan); }
        finally { restoreInFlight.current = false; setBusy(false); }
      }}
      onExportOriginal={async (key) => {
        if (importInFlight.current || exportInFlight.current || restoreInFlight.current) throw new Error("다른 작업이 진행 중입니다.");
        exportInFlight.current = true; setBusy(true);
        try {
          const data = serializeBackup((await readNativeMigrationOriginal(key)).bottles);
          const name = "wine-wisky-photo-migration-original-" + key.slice(-36) + ".json";
          if (await shareBackup(name, data)) setMessage("사진 이전 전 원본을 공유 메뉴에서 외부에 보관해 주세요.");
          else { downloadText(name, data); setMessage("사진 이전 전 원본 다운로드를 요청했어요."); }
        } finally { exportInFlight.current = false; setBusy(false); }
      }} />
    <section className="backup-section">
      <h2>파일에서 술장 가져오기</h2>
      <input hidden type="file" accept=".json,application/json" aria-label="술장 백업 파일" ref={fileRef} onChange={e => { void chooseFile(e.target.files?.[0]); e.target.value = ""; }} />
      <button className="secondary-button" disabled={busy} onClick={() => fileRef.current?.click()}><Upload size={18} />백업 파일 선택</button>
      <p className="backup-help">이 앱의 JSON 백업 파일 · 최대 20MB / 1,000병. 파일은 기기 안에서만 읽습니다. 웹에서는 기기 저장 공간에 따라 더 작은 한도가 적용될 수 있어요.</p>
      {!blocked && bottles.length === 0 && <div className="backup-section">
        <h3>설치에 포함된 테스트 데이터</h3>
        <p>보유 8종 12병, 완병 2종, 구매 예정 1종, 시음 13건의 가상 기록입니다. 인터넷이나 별도 파일 다운로드 없이 사용할 수 있어요. 복원하면 실제 술장에 저장되므로 테스트용 빈 술장에서만 사용할 수 있습니다.</p>
        <button className="secondary-button" disabled={busy} onClick={() => void chooseFile(new File([JSON.stringify(packagedTestBackup)], "내장-테스트-데이터.json", {type:"application/json"}), true)}>내장 테스트 데이터 불러오기</button>
      </div>}
      {busy && <p role="status">파일을 확인하고 있어요…</p>}
      {pending && <div className="backup-preview">
        <h3>복원 미리보기</h3>
        <p className="backup-filename">{pending.filename}</p>
        <p>파일 속 {pending.bottles.length}병 · 사진 {pendingPhotos}장 (대표·원본 포함)</p>
        <p>상태별 {Object.entries(pendingStatuses).map(([status, count]) => `${statusLabel(status as Bottle["status"])} ${count}병`).join(" · ")}</p>
        <ul>{pending.bottles.slice(0, 5).map(b => <li key={b.id}>{b.name} <span>{statusLabel(b.status)}</span></li>)}</ul>
        {pending.bottles.length > 5 && <p>외 {pending.bottles.length - 5}병</p>}
        {pending.builtIn ? <p role="note">테스트 데이터는 빈 술장에만 추가됩니다. 실제 기록이 있는 술장에는 덮어쓰지 않습니다.</p> : <fieldset className="restore-options"><legend>복원 방법</legend>
          <label><input type="radio" name="restore-mode" value="merge" checked={mode === "merge"} disabled={blocked} onChange={() => { setMode("merge"); setConfirmed(false); }} /><span>현재 술장에 추가</span></label>
          <label><input type="radio" name="restore-mode" value="replace" checked={mode === "replace"} onChange={() => { setMode("replace"); setConfirmed(false); }} /><span>백업 내용으로 교체</span></label>
        </fieldset>}
        {mode === "merge" ? <p>새로 추가 {additions}병 · 같은 ID {duplicates}병은 현재 기록을 유지합니다.</p> : <p>{blocked ? "읽지 못한 기존 데이터의 원본을 이 브라우저에 별도 보관한 뒤 교체합니다." : "현재 술장 전체를 파일 속 " + pending.bottles.length + "병으로 교체합니다. 파일에 없는 병은 없어집니다."}</p>}
        <p role="status">복원 후 예상: 전체 {afterRestore.length}병 · 보유 {afterOwned}병 · 위시리스트 {afterWishlist}병 · 완병 {afterFinished}병</p>
        {mode === "replace" && <label className="restore-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>현재 데이터가 교체되는 것을 확인했습니다</span></label>}
        {tooMany && <p className="form-error">추가하면 1,000병을 초과합니다. 더 작은 백업 파일을 선택해 주세요.</p>}
        {restoreInvalid && <p className="form-error" role="alert">복원 후 전체 술장을 백업할 수 없습니다. {restoreCheck?.reason}</p>}
        <button className="camera-button" disabled={busy || tooMany || restoreInvalid || (pending.builtIn && (blocked || bottles.length !== 0 || mode !== "merge")) || (mode === "replace" && !confirmed) || (mode === "merge" && additions === 0)} onClick={async () => {
          if (restoreInvalid || tooMany || (pending.builtIn && (blocked || bottles.length !== 0 || mode !== "merge"))) return;
          if (importInFlight.current || restoreInFlight.current || exportInFlight.current || busy) return;
          restoreInFlight.current = true;
          // Invalidate any pending asynchronous file read before changing the cabinet.
          request.current += 1;
          setError(""); setMessage("");
          setBusy(true);
          try {
            if (!await onRestore(pending.bottles, mode)) { setError("복원하지 못했어요. 기존 술장은 그대로입니다. 저장 공간과 상단 안내를 확인해 주세요."); return; }
            setMessage(mode === "merge" ? additions + "병을 추가했어요." : pending.bottles.length + "병으로 술장을 복원했어요.");
            setPending(null); setConfirmed(false);
          } catch (e) {
            setError(e instanceof Error ? e.message : "복원 중 오류가 발생했습니다. 기존 데이터를 확인해 주세요.");
          } finally { restoreInFlight.current = false; setBusy(false); }
        }}>이 내용으로 복원</button>
        <button className="secondary-button" disabled={busy} onClick={() => { setPending(null); setConfirmed(false); setError(""); }}>복원 취소</button>
      </div>}
    </section>
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="backup-message" role="status">{message}</p>
  </main>;
}
