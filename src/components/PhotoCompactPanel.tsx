import { useEffect, useRef, useState } from "react";
import { formatPhotoPayload, previewCompactPhoto, type CompactPhoto } from "../lib/photoCompact";

export function PhotoCompactPanel({ photo, disabled, onApply }: {
  photo: string;
  disabled: boolean;
  onApply: (source: string, compact: string) => void;
}) {
  const [preview, setPreview] = useState<{source: string; result: CompactPhoto}>();
  const [working, setWorking] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    generation.current += 1;
    setPreview(undefined); setWorking(false); setStatus(""); setError("");
    return () => { generation.current += 1; };
  }, [photo]);
  const result = preview?.source === photo ? preview.result : undefined;

  function dismiss() {
    generation.current += 1;
    setWorking(false); setPreview(undefined); setError(""); setStatus("");
  }
  async function prepare() {
    if (disabled || working) return;
    const token = ++generation.current;
    setWorking(true); setPreview(undefined); setStatus(""); setError("");
    try {
      const candidate = await previewCompactPhoto(photo);
      if (generation.current !== token) return;
      if (candidate) setPreview({source:photo, result:candidate});
      else setStatus("이미 작은 사진이라 줄일 수 있는 용량이 거의 없어요. 현재 사진을 유지합니다.");
    } catch {
      if (generation.current === token) setError("사진 용량을 줄이지 못했어요. 현재 사진은 그대로 유지됩니다.");
    } finally { if (generation.current === token) setWorking(false); }
  }

  return <details className="detail-section photo-compact-panel" onToggle={event => { if (!event.currentTarget.open) dismiss(); }}>
    <summary>사진 용량 줄이기 · {formatPhotoPayload(photo.length)}</summary>
    <p className="intro-copy">대표 사진의 백업 데이터만 줄입니다. 해상도·화질이 낮아질 수 있으니 비교한 뒤 적용하세요. 보존된 복원용 사진은 변경하지 않습니다.</p>
    <button type="button" className="secondary-button" disabled={disabled || working} onClick={()=>void prepare()}>용량 줄이기 미리보기</button>
    {working && <p role="status">줄인 사진을 준비하고 있어요…</p>}
    {result && <div className="cutout-comparison" role="group" aria-label="사진 용량 비교">
      <div><p>현재 · {formatPhotoPayload(result.beforeBytes)}</p><img src={photo} alt="용량 줄이기 전 사진" /></div>
      <div><p>변경 · {formatPhotoPayload(result.afterBytes)}</p><img src={result.image} alt="용량 줄이기 후 사진" /></div>
      <p className="photo-compact-saving" role="status">백업 데이터 {formatPhotoPayload(result.beforeBytes-result.afterBytes)} 감소 ({Math.round((1-result.afterBytes/result.beforeBytes)*100)}%)</p>
      <button type="button" className="camera-button" disabled={disabled} onClick={() => { onApply(photo, result.image); dismiss(); }}>줄인 사진 적용</button>
    </div>}
    {(working || result) && <button type="button" className="secondary-button" onClick={dismiss}>용량 줄이기 취소</button>}
    {status && <p role="status">{status}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <p className="backup-help">적용해도 아직 저장되지 않습니다. 저장 전 이전 사진으로 되돌릴 수 있어요.</p>
  </details>;
}
