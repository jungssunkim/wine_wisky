import { useEffect, useRef, useState } from "react";
import { inspectBackup, MAX_BACKUP_BYTES } from "../lib/cabinetData";
import { isNativeAndroid } from "../lib/nativeBridge";
import { inspectNativeStorageHealth, inspectNativePhotoLayout, listNativeMigrationOriginals, previewNativePhotoCleanup, type PhotoCleanupPlan } from "../lib/nativeStore";
import { assessLegacyPhotoMigrationCapacity, inspectNativePhotoStorage } from "../lib/nativePhotoStore";
import type { Bottle } from "../types";

type Report = {
  backup?: ReturnType<typeof inspectBackup>;
  snapshots?: Awaited<ReturnType<typeof inspectNativeStorageHealth>>;
  photos?: Awaited<ReturnType<typeof inspectNativePhotoStorage>>;
  layout?: Awaited<ReturnType<typeof inspectNativePhotoLayout>>;
  originals?: Awaited<ReturnType<typeof listNativeMigrationOriginals>>;
  migration?: Awaited<ReturnType<typeof assessLegacyPhotoMigrationCapacity>>;
  errors: string[];
};

const formatBytes = (bytes: number) => bytes < 1024 ? bytes + " B" :
  bytes < 1024 * 1024 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1024 / 1024).toFixed(2) + " MB";
const statusLabel = { valid: "정상 형식", damaged: "손상 의심", missing: "없음" } as const;
type Props = {
  bottles: Bottle[]; blocked: boolean; disabled: boolean;
  onMigrate: () => Promise<number>; onCleanup: (plan: PhotoCleanupPlan) => Promise<{count:number;bytes:number}>; onExportOriginal: (key: string) => Promise<void>;
};

export function StorageHealthPanel({ bottles, blocked, disabled, onMigrate, onCleanup, onExportOriginal }: Props) {
  const [report, setReport] = useState<Report>();
  const [checking, setChecking] = useState(false);
  const [cleanup, setCleanup] = useState<PhotoCleanupPlan>();
  const [cleanupConfirmed, setCleanupConfirmed] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [operationMessage, setOperationMessage] = useState("");
  const [operationError, setOperationError] = useState("");
  const run = useRef(0);
  const inFlight = useRef(false);
  const operation = useRef(false);
  // Never display a completed report for a different collection (e.g. after import).
  useEffect(() => {
    run.current += 1; inFlight.current = false; setReport(undefined); setChecking(false); setConfirmed(false); setCleanup(undefined); setCleanupConfirmed(false);
    setOperationMessage(""); setOperationError("");
    return () => { run.current += 1; };
  }, [bottles, blocked]);

  async function check() {
    if (disabled || inFlight.current || operation.current) return;
    inFlight.current = true;
    const token = ++run.current;
    setChecking(true); setReport(undefined); setConfirmed(false); setCleanup(undefined); setCleanupConfirmed(false);
    const result: Report = { errors: [] };
    if (!blocked) {
      try { result.backup = inspectBackup(bottles); }
      catch { result.errors.push("현재 술장의 백업 용량을 확인하지 못했어요."); }
    }
    if (isNativeAndroid()) {
      // Independent diagnostics: one failure must not obscure the remaining results.
      const [snapshots, photos, layout, originals] = await Promise.allSettled([
        inspectNativeStorageHealth(), inspectNativePhotoStorage(), inspectNativePhotoLayout(), listNativeMigrationOriginals()
      ]);
      if (snapshots.status === "fulfilled") result.snapshots = snapshots.value;
      else result.errors.push("현재·직전 저장본 상태를 확인하지 못했어요.");
      if (photos.status === "fulfilled") result.photos = photos.value;
      else result.errors.push("분리 사진 저장소를 확인하지 못했어요.");
      if (layout.status === "fulfilled") result.layout = layout.value;
      else result.errors.push("사진 저장 방식을 확인하지 못했어요.");
      if (originals.status === "fulfilled") result.originals = originals.value;
      else result.errors.push("사진 이전 원본을 확인하지 못했어요.");
      // Hydrated split photos appear inline to the UI, but are not migration candidates.
      if (!blocked && result.layout?.inlinePhotos) {
        try { result.migration = await assessLegacyPhotoMigrationCapacity(bottles); }
        catch { result.errors.push("사진 분리 예상 용량을 확인하지 못했어요."); }
      }
    }
    if (run.current === token) { setReport(result); setChecking(false); inFlight.current = false; }
  }

  const canMigrate = !blocked && !!report?.layout?.inlinePhotos &&
    report.snapshots?.current === "valid" && report.backup?.ready === true &&
    !!report.migration && report.migration.capacity !== "insufficient";
  async function migrate() {
    if (!canMigrate || !confirmed || disabled || operation.current) return;
    operation.current = true; setOperationMessage(""); setOperationError("");
    try {
      const count = await onMigrate();
      setOperationMessage(count ? count + "장의 사진을 분리 저장했어요. 이전 원본도 보존했습니다." : "이미 분리 저장했거나 이전할 사진이 없어요.");
    } catch (e) { setOperationError(e instanceof Error ? e.message : "사진 이전을 마치지 못했어요. 기존 저장본은 유지됩니다."); }
    finally { operation.current = false; setConfirmed(false); }
    await check();
  }

  async function reviewCleanup() {
    if (disabled || blocked || operation.current || checking) return;
    operation.current=true;setCleanupBusy(true);setCleanup(undefined);setCleanupConfirmed(false);setOperationError("");setOperationMessage("");
    const token = run.current;
    try {
      const plan = await previewNativePhotoCleanup();
      if (run.current === token) setCleanup(plan);
    }
    catch(e){if (run.current === token) setOperationError(e instanceof Error?e.message:"사진 정리 후보를 확인하지 못했어요.");}
    finally{operation.current=false;setCleanupBusy(false);}
  }
  async function confirmCleanup() {
    if(!cleanup || !cleanup.candidates.length || !cleanupConfirmed || blocked || disabled || operation.current) return;
    operation.current=true;setCleanupBusy(true);setOperationError("");setOperationMessage("");
    try{
      const result=await onCleanup(cleanup);
      setOperationMessage(result.count+"장의 미참조 사진을 정리했어요. 확보한 사진 용량 "+formatBytes(result.bytes)+".");
    }catch(e){setOperationError(e instanceof Error?e.message:"사진 정리를 중단했습니다.");}
    finally{operation.current=false;setCleanupBusy(false);setCleanup(undefined);setCleanupConfirmed(false);}
    await check();
  }

  return <section className="backup-section storage-health">
    <h2>저장공간 점검</h2>
    <p className="backup-help">백업 가능 여부와 사진 용량을 확인합니다. 점검만으로 등록된 술이나 사진이 변경되지는 않아요.</p>
    <button className="secondary-button" type="button" disabled={disabled || checking || cleanupBusy} onClick={() => { setOperationMessage(""); setOperationError(""); void check(); }}>{checking ? "점검 중…" : "저장 상태 확인"}</button>
    {checking && <p role="status">저장 상태를 확인하고 있어요.</p>}
    {operationMessage && <p role="status">{operationMessage}</p>}
    {operationError && <p className="form-error" role="alert">{operationError}</p>}
    {report && <div className="storage-report" aria-live="polite">
      {report.backup && <>
        <dl className="purchase-details"><div><dt>백업 예상 크기</dt><dd>{formatBytes(report.backup.bytes)} / 20 MB</dd></div>
          <div><dt>보관 사진</dt><dd>{report.backup.photoCount}장 (대표·원본)</dd></div>
          <div><dt>파일 형식 검증</dt><dd>{report.backup.ready ? "통과" : "실패"}</dd></div></dl>
        <progress aria-label="백업 파일 한도 사용량" value={Math.min(report.backup.bytes, MAX_BACKUP_BYTES)} max={MAX_BACKUP_BYTES} />
        {!report.backup.ready ? <p className="form-error" role="alert">{report.backup.reason} 저장된 자료는 변경하지 않았어요.</p> :
          report.backup.bytes >= MAX_BACKUP_BYTES * 0.8 ? <p role="status">백업 파일 한도에 가까워요. 지금 정상 백업을 외부에 보관해 주세요.</p> :
          <p className="backup-help">현재 데이터는 JSON 백업 형식에 맞습니다. 아직 외부 파일을 저장한 것은 아닙니다.</p>}
      </>}
      {blocked && <p className="backup-help">복구가 필요한 술장은 현재 화면의 임시 데이터로 백업 용량을 계산하지 않습니다.</p>}
      {report.snapshots && <dl className="purchase-details">
        <div><dt>현재 저장본</dt><dd>{statusLabel[report.snapshots.current]}{report.snapshots.current === "valid" && !report.snapshots.currentBackupReady ? " · 백업 불가" : ""}</dd></div>
        <div><dt>직전 저장본</dt><dd>{statusLabel[report.snapshots.previous]}{report.snapshots.previous === "valid" && !report.snapshots.previousBackupReady ? " · 백업 불가" : ""}</dd></div>
        <div><dt>보존된 복구 원본</dt><dd>{report.snapshots.preservedCount}건</dd></div>
      </dl>}
      {report.layout && <dl className="purchase-details">
        <div><dt>기존 형식 사진</dt><dd>{report.layout.inlinePhotos}장</dd></div>
        <div><dt>분리 저장 참조</dt><dd>{report.layout.linkedPhotos}장</dd></div>
        <div><dt>이전 전 원본</dt><dd>{report.layout.originalCount}건</dd></div>
      </dl>}
      {report.migration && <dl className="purchase-details">
        <div><dt>분리 대상 사진</dt><dd>{report.migration.photoCount}장 · {formatBytes(report.migration.totalBytes)}</dd></div>
        <div><dt>복사 공간 추정</dt><dd>{report.migration.capacity === "sufficient" ? "여유 있음" : report.migration.capacity === "insufficient" ? "부족" : "확인 불가"}</dd></div>
      </dl>}
      {canMigrate && <div className="restore-options">
        <p className="backup-help">사진을 별도 저장소에 복사하고 검증한 뒤 연결합니다. 이전 전 원본은 남겨 두며, 정상 백업 파일도 직접 보관해 주세요.</p>
        <label className="restore-confirm"><input type="checkbox" checked={confirmed} disabled={disabled} onChange={e => setConfirmed(e.target.checked)} /><span>외부 백업을 보관했고 사진 분리 이전에 동의합니다</span></label>
        <button className="secondary-button" type="button" disabled={disabled || !confirmed} onClick={() => void migrate()}>사진 분리 저장 적용</button>
      </div>}
      {report.photos && <p className="backup-help">별도 사진 저장소: {report.photos.photoCount}장 · {formatBytes(report.photos.totalBytes)}. 별도 정리를 실행하기 전까지 사진을 자동 삭제하지 않습니다.</p>}
      {!blocked && isNativeAndroid() && report.snapshots?.current==="valid" && <div className="backup-preview">
        <h3>사용하지 않는 사진 정리</h3>
        <p className="backup-help">현재·직전 저장본과 모든 보존 원본에서 참조하지 않는 검증된 사진만 정리해요. 복구용·확인 불가 사진은 보존합니다.</p>
        <button className="secondary-button" type="button" disabled={disabled || cleanupBusy || checking} onClick={()=>void reviewCleanup()}>{cleanupBusy?"사진 확인 중…":"정리 가능한 사진 확인"}</button>
        {cleanup && <>
          <p role="status">정리 후보 {cleanup.candidates.length}장 · {formatBytes(cleanup.bytes)} / 보존 {cleanup.protectedCount}장</p>
          {cleanup.candidates.length>0 ? <>
            <label className="restore-confirm"><input type="checkbox" checked={cleanupConfirmed} disabled={disabled || cleanupBusy} onChange={e=>setCleanupConfirmed(e.target.checked)}/><span>외부 백업을 보관했고 미참조 사진 정리에 동의합니다</span></label>
            <button className="secondary-button" type="button" disabled={disabled || cleanupBusy || !cleanupConfirmed} onClick={()=>void confirmCleanup()}>확인한 사진만 정리</button>
          </> : <p className="backup-help">안전하게 정리할 사진이 없습니다.</p>}
        </>}
      </div>}
      {!!report.originals?.length && <div className="backup-preview">
        <h3>사진 이전 전 보존 원본</h3>
        {report.originals.map((original, index) => <div key={original.key}>
          <p>원본 {index+1} · {original.bottleCount}병 · 사진 {original.photoCount}장{!original.backupReady && " · 내보내기 불가"}</p>
          <button className="secondary-button" type="button" disabled={disabled || !original.backupReady} onClick={async () => {
            if (operation.current || disabled) return;
            operation.current = true; setOperationError(""); setOperationMessage("");
            try { await onExportOriginal(original.key); }
            catch (e) { setOperationError(e instanceof Error ? e.message : "원본을 내보내지 못했어요."); }
            finally { operation.current = false; }
          }}>이전 전 원본 {index+1} 백업</button>
        </div>)}
        <p className="backup-help">원본은 확인·내보내기 전용입니다. 자동 복원이나 삭제는 하지 않습니다.</p>
      </div>}
      {report.errors.map(error => <p className="form-error" role="alert" key={error}>{error}</p>)}
    </div>}
  </section>;
}
