import { useAndroidBack } from "../hooks/useAndroidBack";
import { useConfirmLeave, useUnsavedChanges } from "../hooks/useUnsavedChanges";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Camera, ImagePlus } from "lucide-react";
import type { Bottle } from "../types";
import { categories } from "../data/categories";
import { hasNativeCameraBridge, hasInstalledNativeCamera, isNativeAndroid, nativePhoto } from "../lib/nativeBridge";
import { prepareLabelPhoto } from "../lib/bottlePhoto";
import { prepareLabelInput, normalizeLabelCrop, fullLabelCrop, centerLabelCrop, brandLabelCrop, lowerLabelCrop, footerLabelCrop, MAX_VERTICAL_LABEL_TRIM, type LabelCrop } from "../lib/labelImage";
import { defaultLabelCorrection, normalizeLabelCorrection, type LabelCorrection } from "../lib/labelCorrection";
import type { OcrSelection } from "../lib/labelScript";
import { inspectLabelPhoto, type PhotoQuality } from "../lib/labelPhotoQuality";
import { readSmartLabel, hasNativeLabelOcr, formatLabelOcrReport } from "../lib/smartLabelOcr";
import type { NumericLabelConflict } from "../lib/labelFields";
import { makeScanDraft, matchProducts, productCatalog, type CatalogProduct } from "../data/productCatalog";
import { BottleEditor } from "../components/BottleEditor";
import { SystemPhotoPicker } from "../components/SystemPhotoPicker";
import { matchSavedLabels, makeSavedLabelDraft } from "../lib/savedLabelMatch";

export function ScanPage({onSave, onBack, bottles = []}: {onSave: (bottle: Bottle) => Promise<boolean>; onBack: () => void; bottles?: Bottle[]}) {
  const [language,setLanguage]=useState<OcrSelection>("eng");
  const [photo, setPhoto] = useState<string>();
  const ocrSource = useRef<string>();
  const [crop, setCrop] = useState<LabelCrop>({...fullLabelCrop});
  const cropped = Object.values(crop).some(v=>v!==0);
  const [correctionEntry,setCorrectionEntry]=useState<{photo:string;value:LabelCorrection}>();
  const correction=correctionEntry&&correctionEntry.photo===photo?correctionEntry.value:defaultLabelCorrection;
  const [qualityResult,setQualityResult]=useState<{photo:string;crop:LabelCrop;quality:PhotoQuality}>();
  const [correctionPreview,setCorrectionPreview]=useState<{photo:string;value:LabelCorrection;crop:LabelCrop;image:string}>();
  const [backPhoto, setBackPhoto] = useState<string>();
  const [removedFront, setRemovedFront] = useState<{photo:string;ocr?:string;text:string;query:string;backPhoto?:string;backOcr?:string;backText:string;backOpen:boolean;crop:LabelCrop;searched:boolean}>();
  const backOcrSource = useRef<string>();
  const [removedBack, setRemovedBack] = useState<{photo?:string;ocr?:string;text:string;searched:boolean}>();
  const [backText, setBackText] = useState("");
  const [backOpen, setBackOpen] = useState(false);
  const backCamera = useRef<HTMLInputElement>(null);
  const backAlbum = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retryCandidate,setRetryCandidate]=useState<{token:number;side:"front"|"back";before:string;result:string;report:string;placement?:"prefix"|"suffix"}>();
  const [error, setError] = useState("");
  const [nativeFallback, setNativeFallback] = useState<{source:"CAMERA"|"PHOTOS";side:"front"|"back"}>();
  const [seed, setSeed] = useState<Bottle>();
  const [confirmed, setConfirmed] = useState(false);
  const [localReference, setLocalReference] = useState(false);
  const camera = useRef<HTMLInputElement>(null);
  const album = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const task = useRef<ReturnType<typeof readSmartLabel>>();
  const leave = useConfirmLeave();
  // The scan draft is guarded by the parent while the editor handles its own changes.
  useUnsavedChanges(!!photo || !!text || !!backPhoto || !!backText || busy);
  useEffect(() => () => { generation.current++; task.current?.cancel(); }, []);
  function cancel() { generation.current++; task.current?.cancel(); task.current = undefined; setRetryCandidate(undefined); setBusy(false); setMessage("인식을 취소했어요. 글자를 직접 입력할 수도 있어요."); }
  function handleBack() {
    if (busy) cancel();
    else if (seed) leave(() => setSeed(undefined));
    else leave(onBack);
    return true;
  }
  useAndroidBack(20, handleBack);
  // Escape is also supported in a desktop/browser test environment.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (busy) { event.preventDefault(); cancel(); return; }
      if (seed) { event.preventDefault(); leave(() => setSeed(undefined)); }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [busy, seed, leave]);
  // React's current input typings omit the native file-picker cancel event.
  // Register it on the actual DOM inputs to keep Android/WebView cancellation usable.
  useEffect(() => {
    const inputs = [camera.current, album.current, backCamera.current, backAlbum.current].filter((input): input is HTMLInputElement => input !== null);
    const onCancel = () => onPickerCancel();
    for (const input of inputs) input.addEventListener("cancel", onCancel);
    return () => { for (const input of inputs) input.removeEventListener("cancel", onCancel); };
  });
  function onPickerCancel() {
    // Preserve both selected labels and OCR drafts when Android closes a picker.
    setNativeFallback(undefined);
    setError("");
    setMessage("사진 선택을 취소했어요. 기존 라벨은 그대로 유지됩니다.");
  }
  function openFilePicker(input: HTMLInputElement | null) {
    if (!input) { setError("사진 선택기를 열지 못했어요. 다시 시도해 주세요."); return; }
    // Android may not dispatch change when the same photo is selected twice.
    // Reset before opening, not after a pending decode, to support retries.
    try {
      input.value = "";
      input.click();
    } catch {
      setError("사진 선택기를 열지 못했어요. 안드로이드에서는 기본 카메라·갤러리 직접 선택을 이용해 주세요.");
    }
  }
  // A dropped image uses the same validation and registration path as camera/gallery.
  // Do not intercept non-file drops (such as a link or selected text).
  function dropLabelPhoto(event: React.DragEvent<HTMLElement>, side: "front" | "back") {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    if (busy) return;
    // Shared desktop drops often include notes/PDFs beside label photos.
    // Ignore unrelated attachments, but keep byte-level image validation in
    // prepareLabelPhoto so a misleading filename cannot bypass checks.
    const files = Array.from(event.dataTransfer.files).filter(file =>
      file.type.startsWith("image/") ||
      (file.type === "application/octet-stream" && (!file.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name))) ||
      (!file.type && (!file.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name)))
    );
    if (!files.length) {
      setError("사진 파일을 찾지 못했어요. JPG, PNG 또는 HEIC 사진을 놓아 주세요.");
      return;
    }
    // Never silently discard a non-image attachment from a mixed drop: doing so
    // can register the wrong pair when the user expected all files to be reviewed.
    if (files.length !== event.dataTransfer.files.length) {
      setError("사진 이외의 파일이 포함되어 있어요. 사진만 다시 놓아 주세요.");
      return;
    }
    if (files.length === 2) {
      // A two-photo drop on either target is an explicit front/back pair. Prepare both before
      // changing either label, so a bad second image never loses the first.
      void selectPhotoPair(files[0], files[1]);
      return;
    }
    if (files.length !== 1) {
      setError("앞면 한 장 또는 앞면·뒷면 두 장을 놓아 주세요.");
      return;
    }
    // MIME and filename are hints only; shared validation checks image bytes.
    void selectPhoto(files[0], side);
  }
  function allowLabelDrop(event: React.DragEvent<HTMLElement>) {
    if (Array.from(event.dataTransfer.types).includes("Files")) event.preventDefault();
  }
  // Paste an image copied from another app into the same validated photo pipeline.
  // Ignore text-only clipboard contents so OCR text fields keep normal paste behavior.
  function pasteLabelPhoto(event: React.ClipboardEvent<HTMLElement>, side: "front" | "back") {
    if (busy) return;
    // Android WebView and some clipboard providers expose image data only
    // through DataTransferItem, leaving clipboardData.files empty.
    // Some Android WebViews expose only files or only items. Either collection
    // may be absent on a provider-backed paste event; do not lose the image.
    const files = Array.from(event.clipboardData.files ?? []);
    const itemFiles = Array.from(event.clipboardData.items ?? [])
      .filter(item => item.kind === "file")
      .map(item => item.getAsFile())
      .filter((file): file is File => file !== null);
    // Android WebView can expose a placeholder in files while the real image
    // is only available from items. Inspect both, but deduplicate identical File
    // objects so one pasted photo is not mistaken for multiple attachments.
    // Android can wrap the same clipboard attachment in two distinct File objects.
    // Prefer files when available and use items only as a fallback: otherwise a
    // single copied label is mistaken for a front/back pair and registered twice.
    // Some Android providers put a non-image placeholder in files while
    // exposing the real photo only in items. Prefer usable FileList photos,
    // then fall back to item images without duplicating a single attachment.
    const isImageCandidate = (file: File) => file.type.startsWith("image/") ||
      (file.type === "application/octet-stream" && (!file.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name))) ||
      (!file.type && (!file.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name)));
    const primaryImages = files.filter(isImageCandidate);
    const candidates = primaryImages.length ? primaryImages : itemFiles.filter(isImageCandidate);
    // A clipboard can contain both a photo and a PDF or other attachment.
    // Never silently register only the photo: require an unambiguous selection.
    // When FileList contains only provider placeholders, inspect items instead.
    const primaryAttachments = files.length && primaryImages.length ? files : itemFiles;
    if (primaryAttachments.length > candidates.length) {
      event.preventDefault();
      setError("사진 이외의 첨부파일이 포함되어 있어요. 사진만 다시 복사해 주세요.");
      return;
    }
    // Treat MIME/extension as hints only; prepareLabelPhoto validates bytes.
    // Some Android clipboard providers omit both filename and MIME. Pass those
    // anonymous files through byte-signature validation rather than losing photos.
    // Android document providers may also label an actual image as octet-stream.
    // The shared prepareLabelPhoto signature check rejects non-image bytes.
    const images = candidates.filter(file => file.type.startsWith("image/") || file.type === "application/octet-stream" || (!file.type && (!file.name || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(file.name))));
    if (!images.length) return;
    event.preventDefault();
    if (images.length === 2) {
      // Match both gallery pickers: a pair pasted on either target replaces both labels atomically.
      void selectPhotoPair(images[0], images[1]);
      return;
    }
    if (images.length !== 1) {
      setError("앞면 한 장 또는 앞면·뒷면 두 장을 붙여넣어 주세요.");
      return;
    }
    void selectPhoto(images[0], side);
  }
  function pickPhoto(source:"CAMERA"|"PHOTOS") {
    setError(""); setNativeFallback(undefined);
    // Open the Android system picker directly in the original tap. Unlike an
    // asynchronous Camera plugin request, this remains usable on devices where
    // the packaged plugin throws or the WebView bridge is unavailable.
    // The explicit native retry buttons below still support native capture.
    openFilePicker((source==="CAMERA"?camera:album).current);
  }
  async function tryNativePhoto(source:"CAMERA"|"PHOTOS", side:"front"|"back"="front") {
    // When the native Camera plugin is absent, launch the Android WebView file
    // picker during the original tap. Delaying until an awaited rejection loses
    // the user activation required by Android to open the picker.
    if (!hasNativeCameraBridge()) {
      setError("");
      setMessage("기본 사진 선택기를 열었어요.");
      const input = side === "back"
        ? (source === "CAMERA" ? backCamera : backAlbum)
        : (source === "CAMERA" ? camera : album);
      openFilePicker(input.current);
      return;
    }
    const token = ++generation.current;
    setNativeFallback(undefined);
    setError(""); setBusy(true); setMessage("안드로이드 사진 모듈을 확인하고 있어요…");
    let handedOff = false;
    try {
      const file = await nativePhoto(source);
      if (token !== generation.current) return;
      if (file) {
        // selectPhoto owns the decode/save lifecycle and its own generation.
        // Do not clear its busy indicator while image preparation is pending.
        handedOff = true;
        await selectPhoto(file, side);
      } else setMessage("사진 선택을 취소했어요.");
    } catch (e) {
      if (token !== generation.current) return;
      // Preserve the actionable native error instead of hiding it behind a generic retry message.
      // A fresh tap on the fallback button is required by Android WebView user-activation rules.
      const detail = e instanceof Error ? e.message.trim() : "";
      setError(detail || "안드로이드 사진 모듈에서 오류가 발생했어요.");
      // An async native failure loses the original user gesture. Show a fresh
      // tappable fallback instead of trying to open the picker after await.
      setNativeFallback({source,side});
      setMessage(side === "back" ? (source === "CAMERA" ? "뒷면 촬영을 열지 못했어요. 뒷면 라벨 촬영 버튼으로 계속할 수 있어요." : "뒷면 앨범을 열지 못했어요. 뒷면 사진 선택 버튼으로 계속할 수 있어요.") : (source === "CAMERA" ? "네이티브 촬영을 열지 못했어요. 위 라벨 촬영 또는 사진 선택 버튼으로 계속할 수 있어요." : "네이티브 앨범을 열지 못했어요. 위 라벨 사진 선택 버튼으로 계속할 수 있어요."));
    } finally { if (!handedOff && token === generation.current) setBusy(false); }
  }
  function selectDirectGallery(files: File[], side: "front"|"back") {
    if (busy) return;
    if (files.length === 2) void selectPhotoPair(files[0], files[1]);
    else if (files.length === 1) void selectPhoto(files[0], side);
    else if (files.length > 2) setError("앞면·뒷면 사진은 최대 두 장까지 선택해 주세요.");
  }
  async function selectPhotoPair(front: File, rear: File) {
    const token = ++generation.current;
    task.current?.cancel();
    // A successful two-photo retry supersedes an earlier native-camera failure.
    // Keep existing labels until both new photos pass validation.
    setNativeFallback(undefined);
    setBusy(true); setError(""); setMessage("앞면과 뒷면 사진을 함께 확인하고 있어요…");
    try {
      // Validate both before committing either image; preserve existing labels on failure.
      // Decode one label at a time to avoid two large camera images peaking in memory together.
      const first = await prepareLabelPhoto(front);
      if (token !== generation.current) return;
      const second = await prepareLabelPhoto(rear);
      if (token !== generation.current) return;
      setRemovedFront(undefined); setRemovedBack(undefined);
      ocrSource.current = first.ocrSource; backOcrSource.current = second.ocrSource;
      setPhoto(first.photo); setBackPhoto(second.photo); setBackOpen(true);
      setText(""); setBackText(""); setQuery(""); setSearched(false);
      setCrop({...fullLabelCrop});
      setMessage("앞면·뒷면 사진 두 장을 준비했어요. 라벨을 확인하고 읽어 주세요.");
    } catch (e) {
      if (token === generation.current) setError(e instanceof Error ? e.message : "사진 두 장을 읽지 못했어요.");
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  async function selectPhoto(file?: File, side: "front" | "back" = "front") {
    if (!file) return;
    const token = ++generation.current;
    task.current?.cancel(); setNativeFallback(undefined); setBusy(true); setError(""); setMessage("사진을 준비하고 있어요…");
    try {
      const prepared = await prepareLabelPhoto(file);
      if (token !== generation.current) return;
      if (side === "back") {
        setRemovedBack(undefined);
        backOcrSource.current = prepared.ocrSource;
        setBackPhoto(prepared.photo); setBackText(""); setBackOpen(true);
        setSearched(!!text.trim()); setMessage("뒷면 사진을 준비했어요. 뒷면 라벨 읽기를 눌러 주세요.");
      } else {
        setRemovedFront(undefined);
        ocrSource.current = prepared.ocrSource; setCrop({...fullLabelCrop});
        setPhoto(prepared.photo); setText(""); setQuery(""); setSearched(false);
        // A newly selected front may be another bottle. Never mix old rear data.
        setBackPhoto(undefined); setRemovedBack(undefined); backOcrSource.current = undefined; setBackText(""); setBackOpen(false);
        setMessage("사진을 확인한 뒤 라벨 읽기를 눌러 주세요.");
      }
    } catch(e) { if (token === generation.current) setError(e instanceof Error ? e.message : "사진을 읽지 못했어요."); }
    finally { if (token === generation.current) setBusy(false); }
  }
  async function rotatePhoto(direction: "clockwise" | "counterclockwise" = "clockwise", side: "front" | "back" = "front") {
    const selected = side === "back" ? backPhoto : photo;
    if (!selected || busy) return;
    const token = ++generation.current;
    setBusy(true); setError("");
    try {
      const source = new Image();
      source.src = (side === "back" ? backOcrSource.current : ocrSource.current) ?? selected;
      await source.decode();
      const canvas = document.createElement("canvas");
      canvas.width = source.naturalHeight;
      canvas.height = source.naturalWidth;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("사진을 회전할 수 없어요.");
      if (direction === "clockwise") {
        ctx.translate(canvas.width, 0);
        ctx.rotate(Math.PI / 2);
      } else {
        ctx.translate(0, canvas.height);
        ctx.rotate(-Math.PI / 2);
      }
      ctx.drawImage(source, 0, 0);
      // Reuse the same adaptive compressor as camera/gallery imports. A busy
      // label must not become impossible to save merely because it was rotated.
      const rotatedBlob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/jpeg", 0.94));
      if (!rotatedBlob) throw new Error("회전한 사진을 저장할 수 없어요.");
      const rotated = await prepareLabelPhoto(new File([rotatedBlob], "rotated-label.jpg", {type:"image/jpeg"}));
      if (token !== generation.current) return;
      if (side === "back") {
        backOcrSource.current = rotated.ocrSource;
        setBackPhoto(rotated.photo); setBackText(""); setSearched(!!text.trim());
      } else {
        ocrSource.current = rotated.ocrSource; setCrop({...fullLabelCrop});
        setPhoto(rotated.photo); setText(""); setQuery(""); setSearched(false);
      }
      setMessage((side === "back" ? "뒷면 " : "") + (direction === "clockwise" ? "사진을 시계 방향으로 90도 회전했어요." : "사진을 반시계 방향으로 90도 회전했어요."));
    } catch (e) {
      if (token === generation.current) setError(e instanceof Error ? e.message : "사진을 회전하지 못했어요.");
    } finally {
      if (token === generation.current) setBusy(false);
    }
  }
  function swapLabelSides() {
    setRetryCandidate(undefined);
    if (!photo || !backPhoto || busy) return;
    // A mislabeled front/back pair must retain its OCR source and extracted
    // text with the correct image; otherwise registration can mix two labels.
    const previousFront = photo;
    const previousFrontOcr = ocrSource.current;
    const previousText = text;
    setPhoto(backPhoto);
    ocrSource.current = backOcrSource.current;
    setText(backText);
    setQuery(backText.trim());
    setBackPhoto(previousFront);
    backOcrSource.current = previousFrontOcr;
    setBackText(previousText);
    setCrop({...fullLabelCrop});
    setSearched(false);
    setRemovedFront(undefined);
    setRemovedBack(undefined);
    setError("");
    setMessage("앞면과 뒷면 사진·인식 글자를 서로 바꿨어요. 제품 후보를 다시 확인해 주세요.");
  }
  function useRearAsFront() {
    setRetryCandidate(undefined);
    // A rear-only capture should still be registrable as the bottle's main photo.
    // Move the OCR source and text together; do not discard the selected image.
    if (photo || !backPhoto || busy) return;
    setPhoto(backPhoto);
    ocrSource.current = backOcrSource.current;
    setText(backText);
    setQuery(backText.trim());
    setBackPhoto(undefined);
    backOcrSource.current = undefined;
    setBackText("");
    setBackOpen(false);
    setCrop({...fullLabelCrop});
    setSearched(false);
    setRemovedBack(undefined);
    setRemovedFront(undefined);
    setError("");
    setMessage("뒷면 사진을 대표 사진으로 옮겼어요. 제품 정보를 확인하고 등록해 주세요.");
  }
  function updateCorrection(next:Partial<LabelCorrection>){
    if(!photo||busy)return;
    setCorrectionEntry({photo,value:normalizeLabelCorrection({...correction,...next})});
    setCorrectionPreview(undefined);
  }
  async function checkLabelQuality(){
    if(!photo||busy)return;
    const token=++generation.current;
    setBusy(true);setError("");setQualityResult(undefined);
    try{
      const quality=await inspectLabelPhoto(ocrSource.current??photo,crop);
      if(generation.current===token)setQualityResult({photo,crop,quality});
    }catch(e){if(generation.current===token)setError(e instanceof Error?e.message:"사진 품질 확인에 실패했어요.");}
    finally{if(generation.current===token)setBusy(false);}
  }
  async function previewCorrection(){
    if(!photo||busy)return;
    const token=++generation.current;
    setBusy(true);setError("");
    try{
      const result=await prepareLabelInput(ocrSource.current??photo,crop,correction);
      if(generation.current===token)setCorrectionPreview({photo,value:correction,crop,image:result.primary});
    }catch(e){if(generation.current===token)setError(e instanceof Error?e.message:"보정 미리보기에 실패했어요.");}
    finally{if(generation.current===token)setBusy(false);}
  }
  async function recognize(preferNative = true, side: "front" | "back" = "front") {
    const chosen = side === "front" ? photo : backPhoto;
    if (!chosen || busy) return;
    const token = ++generation.current;
    setBusy(true); setError(""); setSearched(false); setRetryCandidate(undefined);
    try {
      setMessage("고해상도 라벨을 준비하고 있어요…");
      const source = side === "front" ? ocrSource.current : backOcrSource.current;
      const inputs = await prepareLabelInput(source ?? chosen, side === "front" ? crop : false, side==="front"?correction:{});
      if (generation.current !== token) return;
      const job = readSmartLabel(inputs.primary, inputs.getRetry, value => { if (generation.current === token) setMessage(value); }, language, preferNative, side, side==="front"&&(crop.top>=50||crop.bottom>=50)?"block":"sparse");
      task.current = job;
      const result = await job.promise;
      if (generation.current !== token) return;
      const report=formatLabelOcrReport(job.getReport());
      const previous=side==="front"?text:backText;
      if (result.trim() && previous.trim() && result.trim()!==previous.trim()) {
        // Re-reading can produce different or worse text. Never silently
        // overwrite a useful result or the user's manually corrected text.
        const placement=side==="front"?(crop.bottom>=50?"prefix":crop.top>=50?"suffix":undefined):undefined;
        setRetryCandidate({token,side,before:previous,result,report,placement});
        setQuery(text.trim()); setSearched(true);
        setMessage("다시 읽은 결과가 달라요. 기존 글자를 유지했어요. "+report);
        return;
      }
      if (result.trim()) {
        if (side === "back") { setBackText(result); setQuery(text.trim()); }
        else { setText(result); setQuery(result); }
        setSearched(true);
      } else {
        // A failed retry must not erase an already useful recognition result.
        setSearched(!!(text.trim() || backText.trim()));
      }
      setMessage(result.trim() ? (side === "back" ? "뒷면 정보를 앞면 라벨과 함께 검토해 주세요." : "읽은 글자를 확인해 주세요. 제품 후보는 확정 결과가 아닙니다.") : "읽을 수 있는 글자를 찾지 못했어요. 기존 글자는 유지했습니다.");
      setMessage(old=>old+" · "+report);
    } catch(e) { if (generation.current === token) setError(e instanceof Error ? e.message : "인식에 실패했어요."); }
    finally { if (generation.current === token) { setBusy(false); task.current = undefined; } }
  }
  async function recognizePair(){
    if(!photo||!backPhoto||busy||(text.trim()&&backText.trim()))return;
    const token=++generation.current;
    setBusy(true);setError("");setRetryCandidate(undefined);setBackOpen(true);
    // Only read missing sides. Existing user edits are never replaced by a
    // bulk action; individual re-read remains available for comparison.
    let front=text, rear=backText;
    const failures:string[]=[],reports:string[]=[];
    try{
      for(const side of ["front","back"] as const){
        if(generation.current!==token)return;
        if((side==="front"?front:rear).trim())continue;
        const label=side==="front"?"앞면":"뒷면";
        try{
          setMessage(label+" 라벨을 준비하고 있어요…");
          const source=side==="front"?(ocrSource.current??photo):(backOcrSource.current??backPhoto);
          const inputs=await prepareLabelInput(source,side==="front"?crop:false,side==="front"?correction:{});
          if(generation.current!==token)return;
          const job=readSmartLabel(inputs.primary,inputs.getRetry,value=>{if(generation.current===token)setMessage(label+" · "+value);},language,true,side,side==="front"&&(crop.top>=50||crop.bottom>=50)?"block":"sparse");
          task.current=job;
          const result=await job.promise;
          if(generation.current!==token)return;
          task.current=undefined;
          reports.push(label+" · "+formatLabelOcrReport(job.getReport()));
          if(!result.trim()){failures.push(label);continue;}
          if(side==="front"){front=result;setText(result);setQuery(result);}
          else{rear=result;setBackText(result);setQuery(front.trim());}
          setSearched(true);
        }catch{
          if(generation.current!==token)return;
          task.current=undefined;failures.push(label);
        }
      }
      if(generation.current!==token)return;
      setSearched(!!(front.trim()||rear.trim()));
      setMessage((failures.length?failures.join("·")+" 인식 결과가 부족해요. 읽은 글자는 유지했어요.":"앞면·뒷면 라벨 읽기가 끝났어요. 자동 입력 초안을 확인해 주세요.")+(reports.length?" · "+reports.join(" / "):""));
      if(failures.length)setError("인식하지 못한 면을 다시 읽거나 직접 입력해 주세요.");
    }finally{if(generation.current===token){setBusy(false);task.current=undefined;}}
  }
  function applyRetryResult() {
    if(!retryCandidate||retryCandidate.token!==generation.current||busy)return;
    const current=retryCandidate.side==="front"?text:backText;
    if(current!==retryCandidate.before){setRetryCandidate(undefined);return;}
    if(retryCandidate.side==="front"){setText(retryCandidate.result);setQuery(retryCandidate.result);}
    else{setBackText(retryCandidate.result);setQuery(text.trim());}
    setSearched(true);setMessage("다시 읽은 글자를 적용했어요. · "+retryCandidate.report);setRetryCandidate(undefined);
  }
  function addFocusedResult(){
    const candidate=retryCandidate;
    if(!candidate||!candidate.placement||candidate.side!=="front"||candidate.token!==generation.current||busy||text!==candidate.before)return;
    const normalized=(line:string)=>line.trim().replace(/\s+/g," ").toLocaleUpperCase();
    const existing=new Set(text.split(/\r?\n/).map(normalized));
    const additions=candidate.result.split(/\r?\n/).filter(line=>{
      const key=normalized(line);if(!key||existing.has(key))return false;existing.add(key);return true;
    }).join("\n");
    if(!additions){setRetryCandidate(undefined);setMessage("이미 있는 라벨 글자예요. 기존 글자를 유지했어요.");return;}
    const combined=candidate.placement==="prefix"?additions+"\n"+text:text+"\n"+additions;
    if(combined.length>2000){setError("라벨 글자 2,000자 제한을 초과해 추가하지 않았어요. 기존 글자를 유지합니다.");return;}
    setText(combined);setQuery(combined);setSearched(true);setRetryCandidate(undefined);setError("");
    setMessage("선택한 영역의 글자를 추가했어요. 중복·충돌하는 정보는 실제 라벨과 확인해 주세요.");
  }
  function choose(product?: CatalogProduct) {
    setLocalReference(false); setSeed(makeScanDraft(text, photo, product, backText)); setConfirmed(!product); setError("");
  }
  function chooseSaved(reference:Bottle) {
    setLocalReference(true); setConfirmed(false); setSeed(makeSavedLabelDraft(text, photo, reference, backText)); setError("");
  }
  if (seed) return <main className="page scan-page">
    <header className="topbar"><div><span className="eyebrow">CONFIRM YOUR BOTTLE</span><h1>제품 확인</h1></div><button className="icon-button" aria-label="인식 결과로 돌아가기" onClick={handleBack}><ChevronLeft /></button></header>
    <p className="intro-copy">제품명·연산을 확인하고 실제 병에 적힌 도수와 용량을 검토해 주세요. 앞면과 뒷면에서 추출한 정보는 초안이며 가격과 페어링은 추정하지 않습니다.</p>
    {seed.sourceLinks?.map(link => <a className="source-link" href={link.url} key={link.url} target="_blank" rel="noopener noreferrer">{link.title} 열기 ↗</a>)}
    {localReference && <p className="backup-help">이전에 직접 등록한 제품 정보를 참고했습니다. 이번 병의 빈티지·도수·용량·가격은 따로 확인해야 합니다.</p>}
    {localReference && <label className="restore-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} /><span>이전 등록 정보와 실제 라벨을 비교했습니다</span></label>}
    {!!seed.sourceLinks?.length && <label className="restore-confirm"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>라벨과 비교했고 이 제품이 맞습니다</span></label>}
    <BottleEditor seed={seed} saveDisabled={!confirmed} onSave={onSave} onCancel={() => setSeed(undefined)} />
  </main>;
  const matches = matchProducts(query);
  const savedMatches = matchSavedLabels(query,bottles,backText);
  const conflicts=new Set<NumericLabelConflict>();
  const extracted = makeScanDraft(text, photo, undefined, backText, conflicts);
  const conflictLabels:Record<NumericLabelConflict,string>={abv:"도수",volumeMl:"용량",vintage:"빈티지",ageYears:"숙성 연수"};
  const hasExtracted = conflicts.size>0 || !!(extracted.name || extracted.country || extracted.region || extracted.ingredients || extracted.vintage || extracted.abv || extracted.volumeMl);
  return <main className="page scan-page">
    <header className="topbar"><div><span className="eyebrow">READ THE LABEL</span><h1>사진으로 술 찾기</h1></div><button className="icon-button" aria-label="등록 메뉴로 돌아가기" onClick={handleBack}><ChevronLeft /></button></header>
    <p className="intro-copy">다국어 라벨 읽기 · 사진은 기기 안에서 처리합니다. Android 내장 인식은 오프라인으로 사용할 수 있고, 보조 인식 엔진은 최초 다운로드에 인터넷이 필요해요.</p>
    <input hidden ref={camera} type="file" aria-label="라벨 촬영 파일" accept="image/*,.heic,.heif" capture="environment" onChange={e => { void selectPhoto(e.target.files?.[0]); e.target.value = ""; }} />
    <input hidden ref={album} type="file" aria-label="라벨 사진 파일" accept="image/*,.heic,.heif" multiple onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length === 2) void selectPhotoPair(files[0], files[1]); else if (files.length === 1) void selectPhoto(files[0]); else if (files.length > 2) setError("앞면·뒷면 사진은 최대 두 장까지 선택해 주세요."); }} />
    <div className="photo-actions" onDragOver={allowLabelDrop} onDrop={event => dropLabelPhoto(event, "front")} onPaste={event => pasteLabelPhoto(event, "front")} tabIndex={0} role="group" aria-label="앞면 사진 붙여넣기 또는 파일 놓기">
      <button className="secondary-button" disabled={busy} onClick={() => pickPhoto("CAMERA")}><Camera size={18} />라벨 촬영</button>
      <button className="secondary-button" disabled={busy} onClick={() => pickPhoto("PHOTOS")}><ImagePlus size={18} />라벨 사진 선택</button>
      <button type="button" className="secondary-button" disabled={busy} onClick={() => openFilePicker(album.current)}><ImagePlus size={18} />앞면·뒷면 사진 2장 선택</button>
      {isNativeAndroid() && <>
        <SystemPhotoPicker label="기본 카메라로 직접 촬영" inputLabel="앞면 기본 카메라 촬영" capture disabled={busy} onFiles={files=>void selectPhoto(files[0])} onDismiss={onPickerCancel} />
        <SystemPhotoPicker label="기본 갤러리에서 직접 선택" inputLabel="앞면 기본 갤러리 선택" multiple disabled={busy} onFiles={files=>selectDirectGallery(files,"front")} onDismiss={onPickerCancel} />
      </>}
      {hasInstalledNativeCamera() && <><button className="secondary-button" disabled={busy} onClick={() => void tryNativePhoto("CAMERA")}>안드로이드 카메라로 다시 시도</button><button className="secondary-button" disabled={busy} onClick={() => void tryNativePhoto("PHOTOS")}>안드로이드 앨범으로 다시 시도</button></>}
    </div>
    <p className="backup-help">사진 2장을 선택하면 첫 번째는 앞면, 두 번째는 뒷면으로 등록합니다. 두 사진 모두 확인된 뒤 적용하며 기존 사진은 실패 시 유지됩니다.</p>
    {isNativeAndroid() && !hasInstalledNativeCamera() && <p className="backup-help" role="status">이 APK에서 네이티브 카메라를 확인할 수 없어 기본 촬영·사진 선택기를 사용합니다. 위 버튼으로 사진을 등록할 수 있어요.</p>}
    {photo && backPhoto && <button type="button" className="secondary-button" disabled={busy} onClick={swapLabelSides}>앞면·뒷면 사진 바꾸기</button>}
    {photo && <><button type="button" className="scan-photo-replace" aria-label="앞면 라벨 사진 교체" disabled={busy} onClick={() => openFilePicker(album.current)}><img className="scan-photo" src={photo} alt="선택한 술 라벨" /></button><button className="secondary-button" disabled={busy} onClick={() => void rotatePhoto("counterclockwise")}>사진 왼쪽 90도 회전</button><button className="secondary-button" disabled={busy} onClick={() => void rotatePhoto("clockwise")}>사진 90도 회전</button><button className="secondary-button" disabled={busy} onClick={() => { setRemovedFront({photo,ocr:ocrSource.current,text,query,backPhoto,backOcr:backOcrSource.current,backText,backOpen,crop:{...crop},searched}); setPhoto(undefined); ocrSource.current = undefined; setCrop({...fullLabelCrop}); setText(""); setQuery(""); setBackPhoto(undefined); setRemovedBack(undefined); backOcrSource.current = undefined; setBackText(""); setBackOpen(false); setSearched(false); setError(""); setMessage("사진을 제거했어요. 필요하면 바로 되돌릴 수 있어요."); }}>선택한 사진 제거</button></>}
    {!photo && removedFront && <button type="button" className="secondary-button" disabled={busy} onClick={() => { setPhoto(removedFront.photo); ocrSource.current=removedFront.ocr; setText(removedFront.text); setQuery(removedFront.query); setBackPhoto(removedFront.backPhoto); backOcrSource.current=removedFront.backOcr; setBackText(removedFront.backText); setBackOpen(removedFront.backOpen); setCrop(removedFront.crop); setSearched(removedFront.searched); setRemovedFront(undefined); setMessage("앞면·뒷면 라벨과 인식 내용을 복원했어요."); }}>사진 제거 취소 · 라벨 정보 복원</button>}
    <p className="backup-help">라벨을 크게, 반사광 없이 찍어 주세요. 선택한 언어 모델은 최초 사용 시 다운로드합니다.</p>
    {photo && <p className="backup-help">라벨 읽기 없이 사진을 유지한 채 직접 등록할 수도 있어요.</p>}
    <label>라벨 언어<select aria-label="라벨 언어" disabled={busy} value={language} onChange={e=>setLanguage(e.target.value as OcrSelection)}><option value="eng">영어</option>{hasNativeLabelOcr()&&<option value="auto">자동 문자 모델 비교 (Android)</option>}<option value="kor">한국어 + 영어</option><option value="jpn">일본어 + 영어</option><option value="chi_sim">중국어 간체 + 영어</option><option value="spa">스페인어 + 영어</option><option value="fra">프랑스어 + 영어</option><option value="ita">이탈리아어 + 영어</option><option value="deu">독일어 + 영어</option><option value="por">포르투갈어 + 영어</option></select></label>
    {language==="auto"&&<p className="backup-help">영어 모델을 먼저 사용하고 결과가 부족하면 한글·일본어·중국어 모델을 비교합니다. 문자 종류 추정이며, 정확한 언어 선택이나 브랜드 확인을 보장하지 않습니다.</p>}
    {photo && <details className="scan-crop-controls">
      <summary>라벨 인식 범위 조정{cropped ? " · 적용 중" : ""}</summary>
      <p className="backup-help">밝은 테두리 안쪽만 읽습니다. 저장되는 술병 사진은 바뀌지 않아요.</p>
      <div className="scan-crop-stage"><div className="scan-crop-image">
        <img src={photo} alt="인식 범위 미리보기" />
        <div className="scan-crop-outline" style={{left:crop.left+"%",right:crop.right+"%",top:crop.top+"%",bottom:crop.bottom+"%"}} />
      </div></div>
      <div className="photo-actions">
        <button className="secondary-button" disabled={busy} onClick={() => {setCrop({...centerLabelCrop});setSearched(false)}}>중앙 라벨 선택</button>
        <button className="secondary-button" disabled={busy} onClick={() => {setCrop({...fullLabelCrop});setSearched(false)}}>전체 사진 선택</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setCrop({...brandLabelCrop});setSearched(false)}}>상단 브랜드 집중</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setCrop({...lowerLabelCrop});setSearched(false)}}>하단 품종·빈티지 집중</button>
        <button type="button" className="secondary-button" disabled={busy} onClick={()=>{setCrop({...footerLabelCrop});setSearched(false)}}>맨 아래 작은 글씨 집중</button>
      </div>
      {([["left","왼쪽"],["right","오른쪽"],["top","위쪽"],["bottom","아래쪽"]] as const).map(([edge,label]) => <label key={edge} className="scan-crop-edge">
        <span>{label} 제외 · {crop[edge]}%</span>
        <input type="range" min={0} max={edge==="top"?MAX_VERTICAL_LABEL_TRIM-crop.bottom:edge==="bottom"?MAX_VERTICAL_LABEL_TRIM-crop.top:35} step={1} value={crop[edge]} disabled={busy} aria-label={label+" 인식 제외 범위"} onChange={e => {setCrop(old=>normalizeLabelCrop({...old,[edge]:Number(e.target.value)}));setSearched(false)}} />
      </label>)}
    </details>}
    {photo&&<details className="scan-crop-controls">
      <summary>촬영 상태 점검</summary>
      <p className="backup-help">선택한 인식 영역의 크기, 밝기, 명암을 확인합니다. 글자 정확도나 반사·초점을 확정하는 검사는 아니에요.</p>
      <button type="button" className="secondary-button scan-read" disabled={busy} onClick={()=>void checkLabelQuality()}>사진 품질 확인</button>
      {qualityResult?.photo===photo&&qualityResult.crop===crop&&<div role="status" className="backup-help">
        <p>인식 영역 {qualityResult.quality.width} × {qualityResult.quality.height}px · 평균 밝기 {qualityResult.quality.brightness}/255 · 명암 차이 {qualityResult.quality.contrast}/255</p>
        {qualityResult.quality.warnings.length?<ul>{qualityResult.quality.warnings.map(w=><li key={w}>{w}</li>)}</ul>:<p>크기·밝기·명암의 간단한 점검에서 큰 문제가 발견되지 않았어요. 실제 글자는 인식 결과로 확인해 주세요.</p>}
      </div>}
    </details>}
    {photo && <details className="scan-crop-controls">
      <summary>라벨 기울기·곡면·조명 보정</summary>
      <p className="backup-help">인식용 사진만 보정합니다. 글자가 기울었거나 병의 양끝에서 좁아질 때 조금씩 조절하세요. 완전히 하얗게 날아간 반사광은 다시 촬영해야 합니다.</p>
      {([["angle","기울기", -15,15,0.5,"°"],["topInset","위쪽 좁은 폭 보정",0,30,1,"%"],["bottomInset","아래쪽 좁은 폭 보정",0,30,1,"%"],["curve","곡면 가장자리 펼치기",0,40,1,"%"]] as const).map(([field,label,min,max,step,unit])=><label key={field} className="scan-crop-edge"><span>{label} · {correction[field]}{unit}</span><input type="range" aria-label={label} min={min} max={max} step={step} disabled={busy} value={correction[field]} onChange={e=>updateCorrection({[field]:Number(e.target.value)})}/></label>)}
      <label className="restore-confirm"><input type="checkbox" checked={correction.localLight} disabled={busy} onChange={e=>updateCorrection({localLight:e.target.checked})}/><span>그림자 및 불균일한 조명 보정</span></label>
      <div className="photo-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>void previewCorrection()}>보정 미리보기</button><button type="button" className="secondary-button" disabled={busy} onClick={()=>updateCorrection(defaultLabelCorrection)}>보정 초기화</button></div>
      {correctionPreview?.photo===photo&&correctionPreview.value===correction&&correctionPreview.crop===crop&&<img className="scan-corrected-preview" src={correctionPreview.image} alt="보정한 인식용 라벨"/>}
    </details>}
    <button className="camera-button scan-read" disabled={!photo || busy} onClick={() => void recognize()}>{language==="eng"?"영문 라벨 읽기":language==="auto"?"자동 라벨 읽기":"선택 언어 라벨 읽기"}</button>
    {photo && backPhoto && (!text.trim() || !backText.trim()) && <button type="button" className="camera-button scan-read" disabled={busy} onClick={()=>void recognizePair()}>{text.trim()||backText.trim()?"남은 라벨 이어서 읽기":"앞면·뒷면 함께 읽기"}</button>}
    {photo && hasNativeLabelOcr() && !busy && !!text && <button className="secondary-button scan-read" onClick={() => void recognize(false)}>다른 인식 엔진으로 다시 읽기</button>}
    {busy && <button className="secondary-button scan-read" onClick={cancel}>인식 취소</button>}
    {!busy && retryCandidate && retryCandidate.token===generation.current && (retryCandidate.side==="front"?text:backText)===retryCandidate.before && <section className="scan-retry-result" aria-label="다시 읽은 라벨 비교">
      <h3>{retryCandidate.side==="front"?"앞면":"뒷면"} 라벨의 다른 인식 결과</h3>
      <p className="backup-help">{retryCandidate.report}. 기존 글자는 유지 중입니다. 실제 라벨과 비교해 선택해 주세요.</p>
      <pre>{retryCandidate.result}</pre>
      <button type="button" className="camera-button scan-read" onClick={applyRetryResult}>다시 읽은 글자 적용</button>
      {retryCandidate.placement&&<button type="button" className="secondary-button scan-read" onClick={addFocusedResult}>{retryCandidate.placement==="prefix"?"영역 글자를 기존 글자 앞에 추가":"영역 글자를 기존 글자 뒤에 추가"}</button>}
      <button type="button" className="secondary-button scan-read" onClick={()=>{setRetryCandidate(undefined);setMessage("기존 라벨 글자를 유지했어요.");}}>기존 글자 유지</button>
    </section>}
    <p className="backup-message" role="status">{message}</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    {nativeFallback && <button type="button" className="camera-button scan-read" disabled={busy} onClick={() => {
      const {source,side} = nativeFallback;
      setNativeFallback(undefined); setError("");
      const input = side === "back" ? (source === "CAMERA" ? backCamera : backAlbum) : (source === "CAMERA" ? camera : album);
      openFilePicker(input.current);
    }}>{nativeFallback.side === "back" ? "뒷면 " : "앞면 "}{nativeFallback.source === "CAMERA" ? "기본 카메라로 촬영하기" : "기본 사진 선택기로 열기"}</button>}
    <form className="confirm-form scan-query" onSubmit={e => { e.preventDefault(); setQuery(text.trim()); setSearched(true); }}>
      <label>라벨 글자 확인·수정<textarea rows={4} maxLength={2000} value={text} disabled={busy} onChange={e => { setText(e.target.value); setRetryCandidate(undefined); setSearched(false); }} placeholder="예: JOHNNIE WALKER BLACK LABEL 40% 700ml" /></label>
      <button className="secondary-button" disabled={busy || !text.trim()} type="submit">글자로 제품 후보 찾기</button>
    </form>
    <details className="scan-back-label" open={backOpen} onToggle={e => setBackOpen(e.currentTarget.open)}>
      <summary>뒷면 라벨 추가 · 도수와 용량 보완</summary>
      <p className="backup-help">앞면 사진은 술장에 그대로 저장됩니다. 같은 병의 뒷면만 추가해 주세요. 앞·뒷면에 서로 다른 수치가 있으면 직접 확인하도록 비워 둡니다.</p>
      <input hidden ref={backCamera} type="file" aria-label="뒷면 라벨 촬영 파일" accept="image/*,.heic,.heif" capture="environment" onChange={e => { void selectPhoto(e.target.files?.[0], "back"); e.target.value = ""; }} />
      <input hidden ref={backAlbum} type="file" aria-label="뒷면 라벨 사진 파일" accept="image/*,.heic,.heif" multiple onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ""; if (files.length === 2) void selectPhotoPair(files[0], files[1]); else if (files.length === 1) void selectPhoto(files[0], "back"); else if (files.length > 2) setError("앞면·뒷면 사진은 최대 두 장까지 선택해 주세요."); }} />
      <div className="photo-actions" onDragOver={allowLabelDrop} onDrop={event => dropLabelPhoto(event, "back")} onPaste={event => pasteLabelPhoto(event, "back")} tabIndex={0} aria-label="뒷면 사진 파일 놓기 또는 이미지 붙여넣기">
        <button className="secondary-button" disabled={busy} onClick={() => openFilePicker(backCamera.current)}>뒷면 라벨 촬영</button>
        <button className="secondary-button" disabled={busy} onClick={() => openFilePicker(backAlbum.current)}>뒷면 사진 선택</button>
        {isNativeAndroid() && <>
          <SystemPhotoPicker label="뒷면 기본 카메라로 직접 촬영" inputLabel="뒷면 기본 카메라 촬영" capture disabled={busy} onFiles={files=>void selectPhoto(files[0],"back")} onDismiss={onPickerCancel} />
          <SystemPhotoPicker label="뒷면 기본 갤러리에서 직접 선택" inputLabel="뒷면 기본 갤러리 선택" multiple disabled={busy} onFiles={files=>selectDirectGallery(files,"back")} onDismiss={onPickerCancel} />
        </>}
        {hasInstalledNativeCamera() && <><button className="secondary-button" disabled={busy} onClick={() => void tryNativePhoto("CAMERA", "back")}>안드로이드 뒷면 촬영 재시도</button><button className="secondary-button" disabled={busy} onClick={() => void tryNativePhoto("PHOTOS", "back")}>안드로이드 뒷면 앨범 재시도</button></>}
      </div>
      {!photo && backPhoto && <button type="button" className="camera-button scan-read" disabled={busy} onClick={useRearAsFront}>뒷면 사진을 대표 사진으로 사용</button>}
      {photo && backPhoto && <button type="button" className="secondary-button scan-read" disabled={busy} onClick={swapLabelSides}>앞면·뒷면 사진과 글자 바꾸기</button>}
      {backPhoto && <>
        <button type="button" className="scan-photo-replace" aria-label="뒷면 라벨 사진 교체" disabled={busy} onClick={() => openFilePicker(backAlbum.current)}><img className="scan-back-photo" src={backPhoto} alt="선택한 뒷면 라벨" /></button>
        <button className="secondary-button" disabled={busy} onClick={() => void rotatePhoto("counterclockwise", "back")}>뒷면 사진 왼쪽 90도 회전</button>
        <button className="secondary-button" disabled={busy} onClick={() => void rotatePhoto("clockwise", "back")}>뒷면 사진 90도 회전</button>
        <button className="camera-button scan-read" disabled={busy} onClick={() => void recognize(true, "back")}>뒷면 라벨 읽기</button>
        {hasNativeLabelOcr() && !busy && !!backText && <button type="button" className="secondary-button scan-read" onClick={()=>void recognize(false,"back")}>뒷면 다른 인식 엔진으로 다시 읽기</button>}
      </>}
      <label className="scan-query">뒷면 라벨 글자<textarea rows={3} maxLength={2000} value={backText} disabled={busy} onChange={e => { setBackText(e.target.value); setRetryCandidate(undefined); setSearched(!!(text.trim() || e.target.value.trim())); setQuery(text.trim()); }} placeholder="예: 13,5% vol · 750 ml" /></label>
      {(backPhoto || backText) && <button className="secondary-button scan-read" disabled={busy} onClick={() => { setRemovedBack({photo:backPhoto,ocr:backOcrSource.current,text:backText,searched}); setBackPhoto(undefined); backOcrSource.current = undefined; setBackText(""); setSearched(!!text.trim()); setMessage("뒷면 정보를 제거했어요. 필요하면 되돌릴 수 있어요."); }}>뒷면 정보 제거</button>}
      {!backPhoto && !backText && removedBack && <button type="button" className="secondary-button scan-read" disabled={busy} onClick={() => { setBackPhoto(removedBack.photo); backOcrSource.current = removedBack.ocr; setBackText(removedBack.text); setSearched(removedBack.searched); setRemovedBack(undefined); setMessage("뒷면 사진과 라벨 글자를 복원했어요."); }}>뒷면 정보 제거 취소 · 사진과 글자 복원</button>}
    </details>
    <p className="backup-help">앱 내 공식 출처 확인 제품 {productCatalog.length}종과 글자를 대조합니다. 전체 웹 검색이나 제품 인증 결과가 아닙니다.</p>
    <details className="supported-products"><summary>현재 지원 제품 보기</summary><ul>{productCatalog.map(p => <li key={p.id}>{p.name}</li>)}</ul></details>
    {searched && <section className="scan-results"><h2>확인할 제품 후보</h2>
      {!matches.length && <p role="status">공식 등록 제품과 일치하지 않아도 라벨에서 읽은 정보로 등록할 수 있어요.</p>}
      {hasExtracted && <section className="scan-extracted" aria-label="라벨 자동 입력 초안">
        <h3>라벨에서 추출한 정보</h3>
        <p>자동 추출 초안 · 실제 라벨과 비교해 주세요. 제품 DB 조회 결과가 아닙니다.</p>
        {conflicts.size>0&&<p role="status" className="backup-help">서로 다른 {Array.from(conflicts).map(field=>conflictLabels[field]).join("·")} 값이 인식되어 자동 입력하지 않았어요. 실제 병의 표기를 확인해 주세요.</p>}
        <dl className="purchase-details">
          <div><dt>제품명</dt><dd>{extracted.name || "브랜드가 불명확해 확인 필요"}</dd></div>
          <div><dt>주류 종류</dt><dd>{extracted.category === "other" ? "확인 필요" : categories.find(c=>c.value===extracted.category)?.label}</dd></div>
          {extracted.brand && <div><dt>라벨 브랜드 추정</dt><dd>{extracted.brand}</dd></div>}
          {extracted.style && <div><dt>스타일</dt><dd>{extracted.style}</dd></div>}
          {extracted.ingredients && <div><dt>품종</dt><dd>{extracted.ingredients}</dd></div>}
          {(extracted.vintage||conflicts.has("vintage")) && <div><dt>빈티지</dt><dd>{extracted.vintage??"충돌 · 확인 필요"}</dd></div>}
          {(extracted.ageYears!==undefined||conflicts.has("ageYears"))&&<div><dt>숙성 연수</dt><dd>{extracted.ageYears!==undefined?extracted.ageYears+"년":"충돌 · 확인 필요"}</dd></div>}
          {extracted.country && <div><dt>원산지</dt><dd>{extracted.country}</dd></div>}
          {extracted.region && <div><dt>지역</dt><dd>{extracted.region}</dd></div>}
          <div><dt>도수</dt><dd>{extracted.abv > 0 ? extracted.abv + "%" : conflicts.has("abv")?"충돌 · 확인 필요":"확인 필요"}</dd></div>
          <div><dt>용량</dt><dd>{extracted.volumeMl > 0 ? extracted.volumeMl + " ml" : conflicts.has("volumeMl")?"충돌 · 확인 필요":"확인 필요"}</dd></div>
        </dl>
        <button className="camera-button" disabled={busy} onClick={() => choose()}>추출 정보로 자동 입력</button>
      </section>}
      {savedMatches.length>0 && <section className="scan-saved-matches" aria-label="이전 등록 제품 참고">
        <h3>내 술장에 등록했던 제품</h3>
        <p className="backup-help">제품명이 정확히 일치한 항목만 참고합니다. 이번 병에 맞는지 확인해 주세요.</p>
        {savedMatches.map(bottle => <div className="scan-saved-candidate" key={bottle.id}>
          <strong>{bottle.name}</strong>
          <p>{[bottle.country,bottle.region,bottle.vintage?String(bottle.vintage):"",bottle.ingredients].filter(Boolean).join(" · ")}</p>
          <button className="secondary-button" disabled={busy} onClick={()=>chooseSaved(bottle)}>이전 등록 정보 참고 · {bottle.name}</button>
        </div>)}
      </section>}
      {matches.map(p => <div className="scan-candidate" key={p.id}>
        <h3>{p.name}</h3><p>{p.note}</p>
        <a className="source-link" href={p.source} target="_blank" rel="noopener noreferrer">{p.brand} 공식 정보 ↗</a>
        <button className="camera-button" onClick={() => choose(p)}>이 후보 확인 · {p.name}</button>
      </div>)}
      {!!text.trim() && <a className="source-link" href={"https://www.google.com/search?q=" + encodeURIComponent(text.trim().slice(0, 250))} target="_blank" rel="noopener noreferrer">이 글자로 웹에서 검색하기 ↗</a>}
    </section>}
    <button type="button" className="secondary-button scan-read" disabled={busy} onClick={() => choose()}>{photo || searched || backText.trim() ? "직접 입력으로 진행" : "카메라 없이 직접 등록하기"}</button>
  </main>;
}
