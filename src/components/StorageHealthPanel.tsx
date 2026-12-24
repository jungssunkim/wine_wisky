import { useEffect, useRef, useState } from "react";
import { inspectBackup, MAX_BACKUP_BYTES } from "../lib/cabinetData";
import { isNativeAndroid } from "../lib/nativeBridge";
import { inspectNativeStorageHealth } from "../lib/nativeStore";
import { assessLegacyPhotoMigrationCapacity, inspectNativePhotoStorage } from "../lib/nativePhotoStore";
import type { Bottle } from "../types";

type Report = {
  backup?: ReturnType<typeof inspectBackup>;
  snapshots?: Awaited<ReturnType<typeof inspectNativeStorageHealth>>;
  photos?: Awaited<ReturnType<typeof inspectNativePhotoStorage>>;
  migration?: Awaited<ReturnType<typeof assessLegacyPhotoMigrationCapacity>>;
  errors: string[];
};

const formatBytes = (bytes: number) => bytes < 1024 ? bytes + " B" :
  bytes < 1024 * 1024 ? (bytes / 1024).toFixed(1) + " KB" : (bytes / 1024 / 1024).toFixed(2) + " MB";
const statusLabel = { valid: "정상 형식", damaged: "손상 의심", missing: "없음" } as const;

export function StorageHealthPanel({ bottles, blocked, disabled }: { bottles: Bottle[]; blocked: boolean; disabled: boolean }) {
  const [report, setReport] = useState<Report>();
  const [checking, setChecking] = useState(false);
  const run = useRef(0);
  const inFlight = useRef(false);
  // Never display a completed report for a different collection (e.g. after import).
  useEffect(() => { run.current += 1; inFlight.current = false; setReport(undefined); setChecking(false); return () => { run.current += 1; }; }, [bottles, blocked]);
  async function check() {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    const token = ++run.current;
    setChecking(true); setReport(undefined);
    const result: Report = { errors: [] };
    if (!blocked) {
      try { result.backup = inspectBackup(bottles); }
      catch { result.errors.push("현재 술장의 백업 용량을 확인하지 못했어요."); }
    }
    if (isNativeAndroid()) {
      // Separate diagnostics: a failure in one must not obscure a healthy result in another.
      const [snapshots, photos, migration] = await Promise.allSettled([
        inspectNativeStorageHealth(), inspectNativePhotoStorage(),
        blocked ? Promise.resolve(undefined) : assessLegacyPhotoMigrationCapacity(bottles)
      ]);
      if (snapshots.status === "fulfilled") result.snapshots = snapshots.value;
      else result.errors.push("현재·직전 저장본 상태를 확인하지 못했어요.");
      if (photos.status === "fulfilled") result.photos = photos.value;
      else result.errors.push("분리 사진 저장소를 확인하지 못했어요.");
      if (migration.status === "fulfilled") result.migration = migration.value;
      else result.errors.push("사진 분리 예상 용량을 확인하지 못했어요.");
    }
    if (run.current === token) { setReport(result); setChecking(false); inFlight.current = false; }
  }
  return <section className="backup-section storage-health">
    <h2>저장공간 점검</h2>
    <p className="backup-help">백업 가능 여부와 사진 용량을 확인합니다. 등록된 술이나 사진은 변경하지 않아요.</p>
    <button className="secondary-button" type="button" disabled={disabled || checking} onClick={() => void check()}>{checking ? "점검 중…" : "저장 상태 확인"}</button>
    {checking && <p role="status">저장 상태를 확인하고 있어요.</p>}
    {report && <div className="storage-report" aria-live="polite">
      {report.backup && <>
        <dl className="purchase-details"><div><dt>백업 예상 크기</dt><dd>{formatBytes(report.backup.bytes)} / 10 MB</dd></div>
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
      {report.migration && <dl className="purchase-details">
        <div><dt>분리 대상 사진</dt><dd>{report.migration.photoCount}장 · {formatBytes(report.migration.totalBytes)}</dd></div>
        <div><dt>복사 공간 추정</dt><dd>{report.migration.capacity === "sufficient" ? "여유 있음" : report.migration.capacity === "insufficient" ? "부족" : "확인 불가"}</dd></div>
      </dl>}
      {report.photos && <p className="backup-help">별도 사진 저장소: {report.photos.photoCount}장 · {formatBytes(report.photos.totalBytes)}. 아직 자동 이전을 실행하지 않습니다.</p>}
      {report.errors.map(error => <p className="form-error" role="alert" key={error}>{error}</p>)}
    </div>}
  </section>;
}
