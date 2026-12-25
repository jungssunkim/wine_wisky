// Decode and resize on-device. The original file and its metadata are never stored.
// Modern Galaxy camera photos can exceed 10MB before compression; the editor
// accepts up to 20MB of source bytes while keeping the stored JPEG under 360KB.
export const MAX_SOURCE_PHOTO_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_LENGTH = 360000;
export const isLocalPhoto = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_PHOTO_LENGTH &&
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);

// mif1/msf1 are generic HEIF container brands also used by AVIF and other
// formats. Only HEIC-specific brands prove that Android can use our HEIC path.
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx"]);
// Some Galaxy gallery providers use a generic major brand (e.g. isom) and
// declare HEIC only among compatible brands in the ftyp box.
export function hasHeicBrand(bytes: Uint8Array): boolean {
  if (bytes.length < 12 || String.fromCharCode(...bytes.slice(4, 8)) !== "ftyp") return false;
  const boxLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (boxLength < 16 || boxLength > bytes.length || boxLength > 4096) return false;
  for (let i = 8; i + 4 <= boxLength; i += 4) {
    if (i === 12) continue; // minor version, not a brand
    if (HEIC_BRANDS.has(String.fromCharCode(...bytes.slice(i, i + 4)))) return true;
  }
  return false;
}

// Some Android content providers omit MIME metadata. Accept only a
// recognizable supported image signature when the declared MIME is absent
// or generic; never trust an extension or an arbitrary binary payload.
export async function supportedPhotoFile(file: File): Promise<boolean> {
  if (!file.size || file.size > MAX_SOURCE_PHOTO_BYTES) return false;
  const type = file.type.toLowerCase();
  const supported = ["image/jpeg", "image/jpg", "image/pjpeg", "image/png", "image/webp", "image/heic", "image/heif"];
  if (type && type !== "application/octet-stream" && !supported.includes(type)) return false;
  const bytes = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const jpeg = bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  const png = bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((byte, i) => bytes[i] === byte);
  const webp = bytes.length >= 12 && [82,73,70,70].every((byte, i) => bytes[i] === byte) &&
    [87,69,66,80].every((byte, i) => bytes[i + 8] === byte);
  // HEIC/HEIF uses an ISO BMFF ftyp box. Android WebView may decode it;
  // accept only verified HEIC brands, then convert to a compact JPEG canvas.
  const heic = hasHeicBrand(bytes);
  // Samsung/Android gallery providers sometimes label JPEG bytes as PNG or
  // HEIC (and vice versa). A verified signature is authoritative for any
  // supported image MIME; non-image MIME and forged image bytes stay rejected.
  return jpeg || png || webp || heic;
}

export async function prepareBottlePhoto(file: File, captureOcrSource?: (source: string) => void): Promise<string> {
  if (!file.size || file.size > MAX_SOURCE_PHOTO_BYTES) throw new Error("20MB 이하의 사진을 선택해 주세요.");
  if (!await supportedPhotoFile(file)) {
    throw new Error("JPG, PNG, WebP 또는 HEIC 사진을 선택해 주세요.");
  }
  // Android document providers often return HEIC with an empty or generic MIME.
  // Identify it from its verified container header so the bitmap fallback is
  // available even when the provider does not label the file correctly.
  const header = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  const heicBrand = hasHeicBrand(header);
  const url = URL.createObjectURL(file);
  try {
    // Some Android WebViews can decode HEIC via ImageBitmap even when the
    // HTMLImageElement decoder rejects the same gallery file.
    let image: CanvasImageSource;
    let width: number;
    let height: number;
    let bitmap: ImageBitmap | undefined;
    try {
      const loaded = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        const timer = window.setTimeout(() => { img.onload = null; img.onerror = null; img.src = ""; reject(new Error("사진을 읽는 데 시간이 오래 걸려요. 다른 사진으로 시도해 주세요.")); }, 15000);
        img.onload = () => { clearTimeout(timer); resolve(img); };
        img.onerror = () => { clearTimeout(timer); reject(new Error("사진을 읽을 수 없어요.")); };
        img.src = url;
      });
      image = loaded;
      width = loaded.naturalWidth;
      height = loaded.naturalHeight;
    } catch (error) {
      if (!heicBrand || typeof createImageBitmap !== "function") throw error;
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        throw new Error("HEIC 사진을 읽을 수 없어요. 갤러리에서 JPG로 변환해 다시 선택해 주세요.");
      }
      image = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    }
    try {
    if (!width || !height || width * height > 50000000) {
      throw new Error("사진 크기가 너무 커요. 해상도를 줄여 다시 선택해 주세요.");
    }
    // The compact bottle photo is for storage, not recognition. Keep a larger
    // transient image from the same decoded source, without persisting it.
    if (captureOcrSource) {
      const ocrCanvas = document.createElement("canvas");
      const ocrRatio = Math.min(1, 2000 / Math.max(width, height));
      ocrCanvas.width = Math.max(1, Math.round(width * ocrRatio));
      ocrCanvas.height = Math.max(1, Math.round(height * ocrRatio));
      const ocrContext = ocrCanvas.getContext("2d");
      if (!ocrContext) throw new Error("라벨 사진을 준비하지 못했어요.");
      ocrContext.fillStyle = "#ffffff";
      ocrContext.fillRect(0, 0, ocrCanvas.width, ocrCanvas.height);
      ocrContext.drawImage(image, 0, 0, ocrCanvas.width, ocrCanvas.height);
      captureOcrSource(ocrCanvas.toDataURL("image/jpeg", 0.94));
    }
    const canvas = document.createElement("canvas");
    const ratio = Math.min(1, 800 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("이 브라우저에서 사진을 처리할 수 없어요.");
    context.fillStyle = "#211811";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    // Busy labels and high-detail photos can exceed the legacy JSON photo limit.
    // Retry at lower JPEG quality and resolution before rejecting a valid image.
    for (const quality of [0.78, 0.65, 0.5]) {
      const photo = canvas.toDataURL("image/jpeg", quality);
      if (isLocalPhoto(photo)) return photo;
    }
    for (const maxEdge of [640, 480, 360]) {
      const scale = Math.min(1, maxEdge / Math.max(canvas.width, canvas.height));
      const smaller = document.createElement("canvas");
      smaller.width = Math.max(1, Math.round(canvas.width * scale));
      smaller.height = Math.max(1, Math.round(canvas.height * scale));
      const smallerContext = smaller.getContext("2d");
      if (!smallerContext) throw new Error("이 브라우저에서 사진을 처리할 수 없어요.");
      smallerContext.drawImage(canvas, 0, 0, smaller.width, smaller.height);
      for (const quality of [0.65, 0.5]) {
        const photo = smaller.toDataURL("image/jpeg", quality);
        if (isLocalPhoto(photo)) return photo;
      }
    }
    throw new Error("사진 용량을 충분히 줄이지 못했어요. 더 작은 사진을 선택해 주세요.");
    } finally { bitmap?.close(); }
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Only the compact photo is stored with the bottle; the OCR source lives in
 * the scan screen and is discarded when the screen is closed or photo removed. */
export async function prepareLabelPhoto(file: File): Promise<{ photo: string; ocrSource: string }> {
  let ocrSource = "";
  const photo = await prepareBottlePhoto(file, source => { ocrSource = source; });
  return { photo, ocrSource: ocrSource || photo };
}
