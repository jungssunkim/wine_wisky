import { isLocalPhoto } from "./bottlePhoto";

export type CompactPhoto = { image: string; beforeBytes: number; afterBytes: number };

// Data URLs are ASCII and are stored inline in portable JSON, so their length
// measures the exact representative-photo payload (not free device storage).
// Never overwrite the input or add a persistent duplicate merely to optimize it.
export async function previewCompactPhoto(source: string): Promise<CompactPhoto | undefined> {
  if (!isLocalPhoto(source)) throw new Error("저장된 사진 형식을 확인하지 못했어요.");
  const image = new Image();
  image.src = source;
  await image.decode();
  const {naturalWidth: width, naturalHeight: height} = image;
  if (!width || !height || width * height > 50000000) throw new Error("사진 크기를 확인하지 못했어요.");
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 480 / Math.max(width, height));
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("사진 용량을 줄일 수 없어요.");
  // PNG/WebP may have transparency from background removal. Never convert
  // such images to JPEG (which would silently replace the transparent pixels).
  const jpeg = source.startsWith("data:image/jpeg;");
  const candidates = jpeg ? ["image/jpeg"] : ["image/webp", "image/png"];
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  for (const mime of candidates) {
    const compact = canvas.toDataURL(mime, 0.65);
    // Some WebViews fall back to PNG when a requested encoding is unavailable.
    if (!compact.startsWith("data:" + mime + ";base64,") || !isLocalPhoto(compact)) continue;
    if (source.length - compact.length >= Math.max(1024, Math.ceil(source.length * 0.05))) {
      return { image: compact, beforeBytes: source.length, afterBytes: compact.length };
    }
  }
  return undefined;
}

export function formatPhotoPayload(bytes: number): string {
  return bytes >= 1024 ? (bytes / 1024).toFixed(1) + " KB" : bytes + " B";
}
