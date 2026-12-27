import { useAndroidBack } from "../hooks/useAndroidBack";
import { createCutout } from "../lib/photoCutout";
import { normalizeBarcode, validBarcode } from "../lib/barcode";

import { useConfirmLeave, useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { validMetadata } from "../lib/bottleMetadata";
import { useEffect, useRef, useState } from "react";
import type { Bottle } from "../types";
import { categories } from "../data/categories";
import { prepareBottlePhoto } from "../lib/bottlePhoto";
import { isNativeAndroid, hasInstalledNativeCamera, nativePhoto } from "../lib/nativeBridge";
import { BottleFigure } from "./BottleFigure";
import { SystemPhotoPicker } from "./SystemPhotoPicker";
import { PhotoCompactPanel } from "./PhotoCompactPanel";

export function BottleEditor({ initial, seed, saveDisabled = false, onSave, onCancel }: {
  initial?: Bottle; seed?: Bottle; saveDisabled?: boolean; onSave: (bottle: Bottle) => Promise<boolean>; onCancel: () => void;
}) {
  const preset = initial ?? seed;
  const [name, setName] = useState(preset?.name ?? "");
  const [barcode,setBarcode]=useState(preset?.barcode??"");
  const [brand, setBrand] = useState(preset?.brand ?? "");
  const [category, setCategory] = useState<Bottle["category"]>(preset?.category ?? "whisky");
  const [country, setCountry] = useState(preset?.country ?? "");
  const [region, setRegion] = useState(preset?.region ?? "");
  const [abv, setAbv] = useState(initial && initial.status !== "wishlist" ? String(initial.abv) : seed && seed.abv > 0 ? String(seed.abv) : "");
  const [volume, setVolume] = useState(initial ? (initial.volumeMl > 0 ? String(initial.volumeMl) : "") : seed ? (seed.volumeMl > 0 ? String(seed.volumeMl) : "") : "700");
  const [price, setPrice] = useState(preset && !preset.priceIsUnknown ? String(preset.price) : "");
  const [purchaseDate, setPurchaseDate] = useState(preset?.purchaseDate ?? "");
  const [purchasePlace, setPurchasePlace] = useState(preset?.purchasePlace ?? "");
  const [ageYears, setAgeYears] = useState(preset?.ageYears === undefined ? "" : String(preset.ageYears));
  const [vintage, setVintage] = useState(preset?.vintage === undefined ? "" : String(preset.vintage));
  const [wish,setWish]=useState(preset?.status==="wishlist");
  const [quantity,setQuantity]=useState(String(preset?.quantity ?? (preset?.status==="finished"?0:1)));
  const [openedAt, setOpenedAt] = useState(preset?.openedAt ?? "");
  const [remaining, setRemaining] = useState(preset?.remainingMl === undefined ? "" : String(preset.remainingMl));
  const [style, setStyle] = useState(preset?.style ?? "");
  const [ingredients, setIngredients] = useState(preset?.ingredients ?? "");
  const [storageMethod, setStorageMethod] = useState(preset?.storageMethod ?? "");
  const [bestBefore, setBestBefore] = useState(preset?.bestBefore ?? "");
  const [pasteurization, setPasteurization] = useState<Bottle["pasteurization"]>(preset?.pasteurization);
  const [note, setNote] = useState(preset?.note ?? "");
  const [pairings, setPairings] = useState(preset?.pairings.join(", ") ?? "");
  const [photo, setPhoto] = useState(preset?.bottleImageUrl);
  const [originalPhoto,setOriginalPhoto]=useState(preset?.originalBottleImageUrl);
  const [removedPhoto,setRemovedPhoto]=useState<{photo?:string;original?:string}>();
  const [replacedPhoto,setReplacedPhoto]=useState<{photo:string;original?:string}>();
  const [cutout,setCutout]=useState<string>();
  const [tolerance,setTolerance]=useState(45);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState("");
  const [fallbackSource, setFallbackSource] = useState<"CAMERA"|"PHOTOS">();
  // Remember each failed native source for this editor session; alternating
  // camera/gallery or cancelling a fallback must not accidentally retry it.
  const failedNativeSources = useRef(new Set<"CAMERA"|"PHOTOS">());
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  const request = useRef(0);
  useEffect(() => () => { request.current += 1; }, []);
  const appearance = categories.find(c => c.value === category)!;
  const draft: Bottle = {
    ...preset, barcode:normalizeBarcode(barcode)||undefined, id: initial?.id ?? "preview", name: name.trim() || "새로운 한 병",
    shortName: name.trim() || "새로운 한 병", brand: brand.trim(), category, country: country.trim(),
    region: region.trim() || undefined, abv: Number(abv), volumeMl: Number(volume), price: Number(price),
    purchaseDate: purchaseDate || undefined, purchasePlace: purchasePlace.trim() || undefined,
    ageYears: ageYears.trim() ? Number(ageYears) : undefined, vintage: vintage.trim() ? Number(vintage) : undefined,
    quantity: Number(quantity), openedAt: openedAt || undefined, remainingMl: remaining.trim() ? Number(remaining) : undefined,
    style: style.trim() || undefined, ingredients: ingredients.trim() || undefined,
    storageMethod: storageMethod.trim() || undefined, bestBefore: bestBefore || undefined,
    pasteurization: category === "makgeolli" ? pasteurization : undefined,
    priceIsUnknown: !price.trim(), note: note.trim(),
    pairings: [...new Set(pairings.split(",").map(p => p.trim()).filter(Boolean))],
    shape: preset?.category === category ? preset.shape : appearance.shape,
    tone: preset?.category === category ? preset.tone : appearance.tone,
    status: initial?.status ?? "owned", bottleImageUrl: photo, originalBottleImageUrl: originalPhoto, entrySource: "manual",
    sourceLinks: preset && name.trim() === preset.name && brand.trim() === preset.brand && category === preset.category ? preset.sourceLinks : undefined
  };
  const originalDraft = useRef(JSON.stringify(draft));
  useUnsavedChanges(JSON.stringify(draft) !== originalDraft.current || busy || !!cutout);
  const leave = useConfirmLeave();
  useAndroidBack(30, () => {
    if (busy) { request.current++; setBusy(false); setError("사진 처리를 취소했어요."); return true; }
    if (cutout) { setCutout(undefined); return true; }
    return false;
  });
  function pickPhoto(source:"CAMERA"|"PHOTOS") {
    if (savingRef.current) return;
    // Android WebView file inputs open the system camera/picker synchronously.
    // Do not wait for a native plugin promise before opening the picker: that
    // loses the user gesture and some devices silently refuse the fallback.
    // The native bridge remains available for separate capture integrations.
    setError("");
    setFallbackSource(undefined);
    const input=(source==="CAMERA"?cameraRef:albumRef).current;
    if(!input){setError("사진 선택기를 열지 못했어요. 다시 시도해 주세요.");return;}
    // Reset before opening: selecting the same photo after cancelling or
    // a failed decode must still emit change in Android's document picker.
    try {
      input.value="";
      input.click();
    } catch {
      // Some Android WebViews reject programmatic file picker activation.
      // Keep the current photo and expose an explicit alternative picker.
      setFallbackSource(source);
      setError(source === "CAMERA"
        ? "카메라 선택기를 열지 못했어요. 갤러리에서 선택하거나 다른 촬영 방법을 이용해 주세요."
        : "사진 선택기를 열지 못했어요. 다른 사진 선택 방법을 이용해 주세요.");
    }
  }
  async function selectPhoto(file?: File) {
    if (busy || savingRef.current) return;
    // Cancelling the system picker is not a photo failure. Preserve the preview
    // and clear stale native-plugin errors without changing the saved bottle.
    if (!file) { setError(""); setFallbackSource(undefined); return; }
    const token = ++request.current;
    setBusy(true); setError("");
    try {
      const result = await prepareBottlePhoto(file);
      if (request.current === token) {setReplacedPhoto(photo ? {photo,original:originalPhoto} : undefined);setPhoto(result);setOriginalPhoto(undefined);setRemovedPhoto(undefined);setCutout(undefined);setFallbackSource(undefined);}
    } catch (e) {
      if (request.current === token) {
        setFallbackSource("PHOTOS");
        setError((e instanceof Error ? e.message : "사진을 처리하지 못했어요.") + " 다른 사진으로 다시 선택할 수 있어요.");
      }
    } finally {
      if (request.current === token) setBusy(false);
    }
  }
  async function retryNativePhoto(source:"CAMERA"|"PHOTOS", forceNative = false) {
    if(busy || savingRef.current)return;
    // After a failed native attempt, the next tap on the primary button must
    // actually open the system picker instead of retrying the broken bridge.
    // The separately labelled native retry controls remain explicit opt-ins.
    if (!forceNative && failedNativeSources.current.has(source)) { pickPhoto(source); return; }
    const token=++request.current;
    setBusy(true);setError("");setFallbackSource(undefined);
    try {
      const file=await nativePhoto(source);
      if(request.current!==token)return;
      failedNativeSources.current.delete(source);
      if(!file)return; // Android picker cancelled: preserve the existing photo.
      const result=await prepareBottlePhoto(file);
      if(request.current===token){setReplacedPhoto(photo ? {photo,original:originalPhoto} : undefined);setPhoto(result);setOriginalPhoto(undefined);setRemovedPhoto(undefined);setCutout(undefined);}
    } catch (e) {
      if(request.current===token){
        // A failed plugin invocation and an invalid photo need different guidance.
        // Keep the existing preview untouched and let the user retry with the
        // Android system picker without relying on the Capacitor bridge.
        const detail=e instanceof Error ? e.message : "";
        const reason=detail && !/^(?:Error|Unknown error)$/i.test(detail) ? detail+" " : "";
        failedNativeSources.current.add(source);
        setFallbackSource(source);
        setError(reason+(source==="CAMERA"
          ?"기본 사진 촬영 또는 사진 선택 버튼으로 다시 시도해 주세요."
          :"기본 사진 선택 버튼으로 다시 시도해 주세요."));
      }
    } finally {if(request.current===token)setBusy(false);}
  }
  async function rotateBottlePhoto(direction: "clockwise" | "counterclockwise") {
    if (!photo || busy) return;
    const token = ++request.current;
    setBusy(true); setError("");
    try {
      const image = new Image();
      image.src = photo;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalHeight;
      canvas.height = image.naturalWidth;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("사진을 회전할 수 없어요.");
      if (direction === "clockwise") {
        context.translate(canvas.width, 0);
        context.rotate(Math.PI / 2);
      } else {
        context.translate(0, canvas.height);
        context.rotate(-Math.PI / 2);
      }
      context.drawImage(image, 0, 0);
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.85));
      if (!blob) throw new Error("회전한 사진을 저장할 수 없어요.");
      const rotated = await prepareBottlePhoto(new File([blob], "rotated-bottle.jpg", {type: "image/jpeg"}));
      if (request.current !== token) return;
      setReplacedPhoto({photo, original: originalPhoto});
      setPhoto(rotated);
      // Keep the unrotated original available for a one-tap restore, including
      // after multiple rotations or a previously applied background cutout.
      setOriginalPhoto(originalPhoto ?? photo);
      setRemovedPhoto(undefined);
      setCutout(undefined);
    } catch (e) {
      if (request.current === token) setError(e instanceof Error ? e.message : "사진을 회전하지 못했어요.");
    } finally {
      if (request.current === token) setBusy(false);
    }
  }
  async function previewCutout(){const source=originalPhoto??photo;if(!source||busy)return;const token=++request.current;setBusy(true);setError("");setCutout(undefined);try{const result=await createCutout(source,tolerance);if(token===request.current)setCutout(result);}catch(e){if(token===request.current)setError(e instanceof Error?e.message:"배경 제거에 실패했어요.");}finally{if(token===request.current)setBusy(false);}}
  return <form className="confirm-form bottle-editor" onSubmit={async e => {
    e.preventDefault();
    if (busy || savingRef.current || saveDisabled || cutout) return;
    setError("");
    if (!name.trim()) { setError("제품명을 입력해 주세요."); return; }
    if ((!wish && !abv.trim()) || !Number.isFinite(draft.abv) || draft.abv < 0 || draft.abv > 100 ||
        (!wish && !volume.trim()) || (volume.trim() !== "" && (!Number.isInteger(draft.volumeMl) || draft.volumeMl < 1 || draft.volumeMl > 100000)) ||
        !Number.isInteger(draft.price) || draft.price < 0 || draft.price > 1000000000) {
      setError("도수·용량·가격을 확인해 주세요."); return;
    }
    if(draft.barcode&&!validBarcode(draft.barcode)){setError("바코드 숫자와 체크 숫자를 확인해 주세요.");return;}
    if (!validMetadata(draft)) { setError("날짜·남은 용량·주류별 입력값을 확인해 주세요."); return; }
    if (draft.pairings.length > 20 || draft.pairings.some(p => p.length > 60)) {
      setError("페어링 음식은 20개까지, 이름은 각각 60자 이내로 입력해 주세요."); return;
    }
    if ((!wish && !quantity.trim()) || !Number.isInteger(draft.quantity) || Number(quantity)<0 || Number(quantity)>999 || (Number(quantity)===0 && draft.remainingMl!==undefined && draft.remainingMl>0)) {setError("보유 수량과 잔량을 확인해 주세요.");return;}
    if (!wish && initial?.status==="wishlist" && (!abv.trim() || !volume.trim() || Number(quantity)<1)) {setError("구매 완료 시 실제 도수·용량·보유 수량을 확인해 주세요.");return;}
    const finished = Number(quantity)===0 || (Number(quantity)===1 && draft.remainingMl===0);
    const normalized: Bottle = {...draft,status:wish?"wishlist":finished?"finished":"owned",quantity:wish?0:finished?0:Number(quantity),remainingMl:wish?undefined:finished?0:draft.remainingMl,finishedAt:!wish&&finished?(preset?.finishedAt ?? new Date().toLocaleDateString("sv-SE").replace(/-/g,".")):undefined};
    // Storage can reject (quota, IndexedDB transaction abort, or private mode).
    // Keep the editor and selected photo intact so the user can retry.
    savingRef.current = true;
    setSaving(true);
    try {
      const saved = await onSave({ ...normalized, id: initial?.id ?? crypto.randomUUID(), shortName: preset?.name === draft.name && preset.shortName.trim() ? preset.shortName : draft.name });
      if (!saved) setError("저장하지 못했어요. 입력 내용은 유지됩니다. 사진을 빼거나 브라우저 저장 설정을 확인한 뒤 다시 시도해 주세요.");
    } catch {
      setError("저장 중 오류가 발생했어요. 입력 내용과 사진은 유지됩니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }}>
    <button type="button" className="editor-preview" onClick={()=>{if(!busy)pickPhoto("PHOTOS");}} disabled={busy} aria-label="술병 사진 미리보기 · 눌러서 사진 선택" onPaste={e=>{if(busy)return;const files=Array.from(e.clipboardData.files??[]);const file=files.find(f=>f.type.startsWith("image/")||/\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name))??files.find(f=>!f.type||f.type==="application/octet-stream");if(file){e.preventDefault();void selectPhoto(file);}}} onDragOver={e=>{e.preventDefault();if(!busy)e.dataTransfer.dropEffect="copy";}} onDrop={e=>{e.preventDefault();if(busy)return;const files=Array.from(e.dataTransfer.files??[]);const file=files.find(f=>f.type.startsWith("image/")||/\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name))??files.find(f=>!f.type||f.type==="application/octet-stream");if(file)void selectPhoto(file);else setError("JPG·PNG·WebP·HEIC/HEIF 사진 파일을 끌어놓아 주세요.");}}><BottleFigure bottle={draft} empty={draft.status === "finished"} /></button>
    <div className="photo-actions">
      <input hidden ref={cameraRef} type="file" aria-label="술병 사진 촬영 파일" accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" capture="environment" onChange={e => { void selectPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      <input hidden ref={albumRef} type="file" aria-label="술병 사진 파일" accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" onChange={e => { void selectPhoto(e.target.files?.[0]); e.target.value = ""; }} />
      {busy && <button type="button" className="secondary-button" onClick={() => { request.current += 1; setBusy(false); setFallbackSource(undefined); setError("사진 처리를 취소했어요. 기존 사진은 그대로 유지됩니다."); }}>사진 처리 취소</button>}
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { if (isNativeAndroid() && hasInstalledNativeCamera()) void retryNativePhoto("CAMERA"); else pickPhoto("CAMERA"); }}>사진 촬영</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => { if (isNativeAndroid() && hasInstalledNativeCamera()) void retryNativePhoto("PHOTOS"); else pickPhoto("PHOTOS"); }}>사진 선택</button>
      {isNativeAndroid() && <>
        <SystemPhotoPicker label="기본 카메라로 직접 촬영" inputLabel="안드로이드 기본 카메라 촬영" capture disabled={busy || saving} onFiles={files=>void selectPhoto(files[0])} onDismiss={()=>void selectPhoto()} />
        <SystemPhotoPicker label="기본 갤러리에서 직접 선택" inputLabel="안드로이드 기본 갤러리 사진 선택" disabled={busy || saving} onFiles={files=>void selectPhoto(files[0])} onDismiss={()=>void selectPhoto()} />
      </>}
      <div className="photo-drop-target" role="group" aria-label="술병 사진 붙여넣기 또는 끌어놓기"
        onDragOver={e=>{if(!busy){e.preventDefault();e.dataTransfer.dropEffect="copy";}}}
        onDrop={e=>{e.preventDefault();if(busy)return;const files=Array.from(e.dataTransfer.files??[]);const file=files.find(f=>f.type.startsWith("image/")||/\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name))??files.find(f=>!f.type||f.type==="application/octet-stream");if(file)void selectPhoto(file);else setError("JPG·PNG·WebP·HEIC/HEIF 사진 파일을 끌어놓아 주세요.");}}
        onPaste={e=>{if(busy)return;const files=Array.from(e.clipboardData.files??[]);const file=files.find(f=>f.type.startsWith("image/")||/\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name))??files.find(f=>!f.type||f.type==="application/octet-stream");if(file){e.preventDefault();void selectPhoto(file);}}}
        tabIndex={0}>PC에서는 사진을 끌어놓거나, 이 영역을 선택한 뒤 Ctrl+V로 붙여넣을 수 있어요.</div>
      {isNativeAndroid() && hasInstalledNativeCamera() && <>
        <p className="photo-native-help">안드로이드 카메라가 열리지 않으면 위의 기본 카메라·갤러리 직접 선택을 이용할 수 있어요. 선택한 사진과 작성 중인 내용은 유지됩니다.</p>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>void retryNativePhoto("CAMERA", true)}>네이티브 촬영 다시 시도</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>void retryNativePhoto("PHOTOS", true)}>네이티브 앨범 다시 시도</button>
      </>}
      {photo && <><button type="button" className="secondary-button" disabled={busy} onClick={() => void rotateBottlePhoto("counterclockwise")}>술병 사진 왼쪽 90도 회전</button><button type="button" className="secondary-button" disabled={busy} onClick={() => void rotateBottlePhoto("clockwise")}>술병 사진 오른쪽 90도 회전</button></>}
      {photo && replacedPhoto && <button type="button" className="secondary-button" disabled={busy} onClick={() => {setPhoto(replacedPhoto.photo);setOriginalPhoto(replacedPhoto.original);setReplacedPhoto(undefined);setRemovedPhoto(undefined);setCutout(undefined);setError("");}}>이전 사진으로 되돌리기</button>}
      {photo && <button type="button" className="text-button" disabled={busy} onClick={() => { setRemovedPhoto({photo,original:originalPhoto});setPhoto(undefined);setOriginalPhoto(undefined);setReplacedPhoto(undefined);setCutout(undefined); setError(""); }}>사진 제거</button>}
      {!photo && removedPhoto?.photo && <button type="button" className="secondary-button" disabled={busy} onClick={() => {setPhoto(removedPhoto.photo);setOriginalPhoto(removedPhoto.original);setRemovedPhoto(undefined);setError("");}}>사진 제거 취소</button>}
    </div>
    {photo && <PhotoCompactPanel photo={photo} disabled={busy || saving || !!cutout} onApply={(source, compact) => {
      if (busy || savingRef.current || cutout || photo !== source) return;
      setReplacedPhoto({photo, original:originalPhoto});
      setPhoto(compact); setRemovedPhoto(undefined); setError("");
    }} />}
    {photo&&<section className="detail-section"><h2>사진 배경 제거 (실험 기능)</h2><p className="intro-copy">단색 배경에서 효과적이에요. 투명한 술병이나 복잡한 배경은 잘못 지워질 수 있습니다. 결과 확인 후 적용하세요.</p><label>제거 강도 {tolerance}<input type="range" min="10" max="100" step="5" value={tolerance} disabled={busy} onChange={e=>{setTolerance(Number(e.target.value));setCutout(undefined);}}/></label><button type="button" className="secondary-button" disabled={busy} onClick={()=>void previewCutout()}>배경 제거 미리보기</button>{cutout&&<div className="cutout-comparison"><div><p>원본</p><img src={originalPhoto??photo} alt="배경 제거 전"/></div><div><p>제거 결과</p><img src={cutout} alt="배경 제거 후"/></div><button type="button" className="camera-button" onClick={()=>{setOriginalPhoto(originalPhoto??photo);setPhoto(cutout);setCutout(undefined);}}>제거 결과 적용</button><button type="button" className="secondary-button" onClick={()=>setCutout(undefined)}>미리보기 취소</button></div>}{originalPhoto&&<button type="button" className="secondary-button" disabled={busy} onClick={()=>{setPhoto(originalPhoto);setOriginalPhoto(undefined);setCutout(undefined);}}>원본 사진 복원</button>}</section>}
    <p className="intro-copy" role="status">{busy ? "사진 크기를 줄이고 있어요…" : photo ? "사진 준비 완료! 위 미리보기를 확인하고 아래 저장 버튼을 눌러 술과 함께 등록해 주세요. 사진을 바꾸거나 제거해도 저장 전까지 기존 술 정보는 변경되지 않아요." : "사진 촬영 또는 사진 선택 버튼으로 술병 사진을 추가할 수 있어요. JPG·PNG·WebP·HEIC/HEIF (기기 지원 시), 원본 최대 20MB (저장 시 자동 압축)."}</p>
    
    {error && <p className="form-error" role="alert">{error}</p>}
    {fallbackSource && !busy && <div role="group" aria-label="사진 불러오기 대체 방법"><p className="intro-copy">시스템 선택기가 열리지 않으면 아래 파일 선택 영역을 직접 눌러 주세요. 기존 사진과 작성 중인 내용은 유지됩니다.</p><label className="secondary-button" style={{display:"inline-block",position:"relative",overflow:"hidden",cursor:"pointer"}}>기본 {fallbackSource==="CAMERA"?"사진 촬영":"사진 선택"}으로 계속<input type="file" aria-label="복구용 사진 파일 선택" disabled={saving} accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" {...(fallbackSource==="CAMERA"?{capture:"environment" as const}:{})} style={{position:"absolute",inset:0,opacity:0,width:"100%",height:"100%",cursor:"pointer"}} onChange={e=>{void selectPhoto(e.target.files?.[0]);e.target.value="";}} /></label>{fallbackSource==="CAMERA" && <label className="secondary-button" style={{display:"inline-block",position:"relative",overflow:"hidden",cursor:"pointer"}}>촬영이 안 되면 갤러리에서 선택<input type="file" aria-label="복구용 갤러리 사진 선택" disabled={saving} accept="image/*,image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" style={{position:"absolute",inset:0,opacity:0,width:"100%",height:"100%",cursor:"pointer"}} onChange={e=>{void selectPhoto(e.target.files?.[0]);e.target.value="";}} /></label>}</div>}
    <label>제품 바코드<input inputMode="numeric" maxLength={20} value={barcode} onChange={e=>setBarcode(e.target.value)} placeholder="EAN / UPC / GTIN · 선택 입력" /></label>
    <label>제품명 *<input required maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="예: 발베니 더블우드 12" /></label>
    <label>술 종류<select value={category} onChange={e => setCategory(e.target.value as Bottle["category"])}>{categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
    <label>브랜드<input maxLength={100} value={brand} onChange={e => setBrand(e.target.value)} placeholder="선택 입력" /></label>
    <div className="editor-fields">
      <label>원산지<input maxLength={80} value={country} onChange={e => setCountry(e.target.value)} placeholder="예: 스코틀랜드" /></label>
      <label>지역<input maxLength={80} value={region} onChange={e => setRegion(e.target.value)} placeholder="예: 스페이사이드" /></label>
      <label>도수 (%) *<input type="number" required={!wish} min="0" max="100" step="0.1" value={abv} onChange={e => setAbv(e.target.value)} /></label>
      <label>용량 (ml) *<input type="number" required={!wish} min="1" max="100000" step="1" value={volume} onChange={e => setVolume(e.target.value)} /></label>
    </div>
    <label>구매 가격 (원)<input type="number" min="0" max="1000000000" step="1" value={price} onChange={e => setPrice(e.target.value)} placeholder="모르면 비워 두세요" /></label>
    <div className="editor-fields">
      <label>구매일<input type="date" min="0001-01-01" max="9999-12-31" value={purchaseDate} onChange={e => setPurchaseDate(e.target.value)} /></label>
      <label>구매처<input maxLength={100} value={purchasePlace} onChange={e => setPurchasePlace(e.target.value)} placeholder="선택 입력" /></label>
      <label>숙성 연수 (년)<input type="number" min="0" max="200" step="1" value={ageYears} onChange={e => setAgeYears(e.target.value)} placeholder="미표기 시 비워 두세요" /></label>
      <label>빈티지 (연도)<input type="number" min="1000" max="9999" step="1" value={vintage} onChange={e => setVintage(e.target.value)} placeholder="예: 2020" /></label>
    </div>
    {preset?.status==="wishlist" && <label>관리 상태<select value={wish?"wishlist":"owned"} onChange={e=>{const buying=e.target.value==="owned";setWish(!buying);setQuantity(buying?"1":"0");if(buying){setAbv("");setVolume("");setRemaining("");}}}><option value="wishlist">구매 예정</option><option value="owned">구매 완료</option></select></label>}
    <label>보유 수량 (병)<input type="number" min="0" max="999" step="1" required value={quantity} onChange={e=>setQuantity(e.target.value)} /></label>
    <label>개봉일<input type="date" value={openedAt} onChange={e => setOpenedAt(e.target.value)} /></label>
    <label>남은 용량 (ml)<input type="number" min="0" max={Number(volume) || undefined} step="1" value={remaining} onChange={e => setRemaining(e.target.value)} placeholder="개봉한 한 병의 잔량 · 미입력 가능" /></label>
    <label>세부 스타일<input maxLength={100} value={style} onChange={e => setStyle(e.target.value)} placeholder={category === "wine" ? "예: 레드, 스파클링" : category === "whisky" ? "예: 싱글몰트, 버번" : category === "soju" ? "예: 증류식, 희석식" : "제품 라벨에 표시된 종류"} /></label>
    <label>{category === "wine" ? "포도 품종" : "원재료"}<input maxLength={100} value={ingredients} onChange={e => setIngredients(e.target.value)} /></label>
    <label>보관 방법<input maxLength={100} value={storageMethod} onChange={e => setStorageMethod(e.target.value)} placeholder="제품 라벨 기준 (예: 냉장)" /></label>
    <label>소비기한·품질유지기한 (라벨 기준)<input type="date" min="0001-01-01" max="9999-12-31" value={bestBefore} onChange={e => setBestBefore(e.target.value)} /></label>
    {category === "makgeolli" && <label>살균 여부<select value={pasteurization ?? ""} onChange={e => setPasteurization(e.target.value === "pasteurized" ? "pasteurized" : e.target.value === "unpasteurized" ? "unpasteurized" : undefined)}><option value="">미입력</option><option value="unpasteurized">생막걸리 (비살균)</option><option value="pasteurized">살균</option></select></label>}
    <label>술 설명<textarea rows={3} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} placeholder="라벨에 적힌 특징이나 기억할 정보를 남겨보세요." /></label>
    <label>페어링 음식<textarea rows={2} maxLength={1200} value={pairings} onChange={e => setPairings(e.target.value)} placeholder="치즈, 스테이크처럼 쉼표로 구분해 주세요." /></label>
    <button className="camera-button" type="submit" disabled={busy || saving || saveDisabled || !!cutout}>{saving ? "저장 중…" : initial ? "변경사항 저장" : "내 술장에 저장"}</button>
    <button className="secondary-button" type="button" disabled={saving} onClick={()=>leave(onCancel)}>취소</button>
  </form>;
}
