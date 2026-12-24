import type { Bottle } from "../types";
import { isImportable, MAX_BACKUP_BOTTLES } from "./cabinetData";
import { ensureReferencedNativePhotos, isNativePhotoReference, readReferencedNativePhotos, type NativePhotoReference } from "./nativePhotoStore";

export type StoredCabinet = { version: 1; bottles: Bottle[] };
type PhotoField = "bottleImageUrl" | "originalBottleImageUrl";
type PhotoLink = NativePhotoReference & { bottleId: string; field: PhotoField };
export type SplitCabinet = { version: 2; bottles: Bottle[]; photos: PhotoLink[]; photoCount: number; photoManifestDigest: string };
export type CabinetDiskRecord = StoredCabinet | SplitCabinet;
const fields: PhotoField[] = ["bottleImageUrl", "originalBottleImageUrl"];
async function manifestDigest(photos: PhotoLink[]): Promise<string> {
  const canonical = JSON.stringify(photos.map(link => [link.bottleId, link.field, link.photoId, link.digest]));
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

export function validateSnapshot(value: unknown): value is StoredCabinet {
  if (!value || typeof value !== "object") return false;
  const s = value as StoredCabinet;
  return s.version === 1 && Array.isArray(s.bottles) && s.bottles.length <= MAX_BACKUP_BOTTLES &&
    Array.from(s.bottles).every(isImportable) && new Set(s.bottles.map(b => b.id)).size === s.bottles.length;
}

export function validateSplitSnapshot(value: unknown): value is SplitCabinet {
  if (!value || typeof value !== "object") return false;
  const s = value as SplitCabinet;
  if (s.version !== 2 || !validateSnapshot({ version: 1, bottles: s.bottles }) ||
      s.bottles.some(b => fields.some(field => b[field] !== undefined)) ||
      !Array.isArray(s.photos) || !s.photos.length || s.photos.length > s.bottles.length * 2 ||
      s.photoCount !== s.photos.length || typeof s.photoManifestDigest !== "string" ||
      !/^[0-9a-f]{64}$/.test(s.photoManifestDigest)) return false;
  const bottleIds = new Set(s.bottles.map(b => b.id));
  const byBottle = new Map<string, Set<PhotoField>>();
  const digests = new Map<string, string>();
  for (const link of s.photos) {
    if (!link || typeof link !== "object" || !isNativePhotoReference(link) ||
        !bottleIds.has(link.bottleId) || !fields.includes(link.field)) return false;
    const seen = byBottle.get(link.bottleId) ?? new Set<PhotoField>();
    if (seen.has(link.field)) return false;
    seen.add(link.field); byBottle.set(link.bottleId, seen);
    const digest = digests.get(link.photoId);
    if (digest && digest !== link.digest) return false;
    digests.set(link.photoId, link.digest);
  }
  return [...byBottle.values()].every(seen => !seen.has("originalBottleImageUrl") || seen.has("bottleImageUrl"));
}

export function countInlinePhotos(s: StoredCabinet): number {
  return s.bottles.reduce((n, b) => n + Number(!!b.bottleImageUrl) + Number(!!b.originalBottleImageUrl), 0);
}

/** UI/domain data and portable v1 JSON stay unchanged; only the disk format
 * stores independent immutable blobs instead of the inline strings. */
export async function encodeNativeSnapshot(snapshot: StoredCabinet, recoverDamaged = false): Promise<CabinetDiskRecord> {
  if (!validateSnapshot(snapshot)) throw new Error("저장할 데이터가 올바르지 않습니다.");
  // Preserve photo-free v1 records, including preexisting recovery semantics.
  const input = structuredClone(snapshot);
  const urls = input.bottles.flatMap(b => fields.flatMap(field => b[field] ? [b[field]!] : []));
  if (!urls.length) return input;
  const refs = await ensureReferencedNativePhotos(urls, recoverDamaged);
  const photos: PhotoLink[] = [];
  const bottles = input.bottles.map(b => {
    const metadata = { ...b };
    for (const field of fields) {
      const url = b[field];
      if (url) {
        const ref = refs.get(url);
        if (!ref) throw new Error("사진 분리 저장에 실패했습니다.");
        photos.push({ bottleId: b.id, field, ...ref });
      }
      delete metadata[field];
    }
    return metadata;
  });
  const encoded: SplitCabinet = { version: 2, bottles, photos, photoCount: photos.length, photoManifestDigest: await manifestDigest(photos) };
  if (!validateSplitSnapshot(encoded)) throw new Error("사진 분리 저장 검증에 실패했습니다.");
  return encoded;
}

export async function decodeNativeSnapshot(value: unknown): Promise<StoredCabinet> {
  if (validateSnapshot(value)) return value;
  if (!validateSplitSnapshot(value)) throw new Error("저장된 데이터가 올바르지 않습니다.");
  const snapshot = structuredClone(value);
  if (await manifestDigest(snapshot.photos) !== snapshot.photoManifestDigest)
    throw new Error("사진 참조 목록이 변경되었거나 손상되었습니다.");
  const images = await readReferencedNativePhotos(snapshot.photos);
  const byId = new Map(snapshot.bottles.map(b => [b.id, b]));
  for (const link of snapshot.photos) {
    const url = images.get(link.photoId);
    if (!url) throw new Error("참조된 사진을 찾지 못했습니다.");
    byId.get(link.bottleId)![link.field] = url;
  }
  const hydrated: StoredCabinet = { version: 1, bottles: snapshot.bottles };
  if (!validateSnapshot(hydrated)) throw new Error("분리된 술장 데이터가 올바르지 않습니다.");
  return hydrated;
}
