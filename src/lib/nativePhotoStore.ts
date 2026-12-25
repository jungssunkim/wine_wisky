/** Independent, additive photo storage. No migration or deletion occurs here. */
const DB_NAME = "cabinet-photo-v1";
const STORE = "photos";
const MAX_PHOTO_BYTES = 12 * 1024 * 1024;
function openPhotoDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
    };
    let blocked = false;
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error("사진 저장소 사용 중"));
    };
    request.onsuccess = () => {
      const db = request.result;
      // A blocked open can eventually succeed after its promise was rejected.
      // Never leak that late connection or allow it to block future upgrades.
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
function validatePhoto(blob: Blob): void {
  if (!(blob instanceof Blob) || !["image/jpeg", "image/png", "image/webp"].includes(blob.type) || blob.size === 0 || blob.size > MAX_PHOTO_BYTES)
    throw new Error("지원하지 않거나 너무 큰 사진입니다.");
}
/** Writes a new photo without touching existing snapshots or photo records. */
export async function saveNativePhoto(blob: Blob): Promise<string> {
  validatePhoto(blob);
  // Direct camera/gallery writes need the same conservative quota protection
  // as legacy migration. An unknown estimate is advisory; a known shortage
  // must fail before allocating an IndexedDB record.
  const capacity = await assessPhotoBytesCapacity(1, blob.size);
  if (capacity.capacity === "insufficient")
    throw new Error("사진 저장공간이 부족합니다. 기존 사진은 유지됩니다.");
  const id = crypto.randomUUID();
  // Match the canonical keys accepted by reads and storage diagnostics.
  // A faulty UUID provider must not create an unreadable photo record.
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id))
    throw new Error("사진 참조 생성에 실패했습니다. 기존 사진은 유지됩니다.");
  const db = await openPhotoDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).add(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("사진 저장 실패"));
    });
    // A committed transaction is not proof that a photo can be read back.
    // Never return a reference to a missing or altered image.
    const stored = await new Promise<Blob>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(id);
      tx.oncomplete = () => request.result instanceof Blob
        ? resolve(request.result)
        : reject(new Error("사진 저장 검증에 실패했습니다."));
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    if (stored.type !== blob.type || stored.size !== blob.size)
      throw new Error("사진 저장 검증에 실패했습니다.");
    const [source, persisted] = await Promise.all([blob.arrayBuffer(), stored.arrayBuffer()]);
    const a = new Uint8Array(source), b = new Uint8Array(persisted);
    if (a.some((byte, index) => byte !== b[index]))
      throw new Error("사진 저장 검증에 실패했습니다.");
    return id;
  } finally { db.close(); }
}
/** Missing photo references are explicit errors, never silently blank images. */
export async function readNativePhoto(id: string): Promise<Blob> {
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) throw new Error("올바르지 않은 사진 참조입니다.");
  const db = await openPhotoDB();
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).get(id);
      tx.oncomplete = () => {
        if (!(request.result instanceof Blob)) { reject(new Error("사진을 찾을 수 없습니다.")); return; }
        try { validatePhoto(request.result); resolve(request.result); } catch (error) { reject(error); }
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Decode legacy inline photos before a future opt-in migration. This function
 * never changes or deletes the original bottle data. */
export function decodeLegacyPhotoDataUrl(value: string): Blob {
  // Bound input length before applying the Base64 regex: malformed giant strings
  // must not consume unbounded parsing work or allocate decoded image memory.
  if (typeof value !== "string" || value.length > 64 + Math.ceil(MAX_PHOTO_BYTES / 3) * 4)
    throw new Error("기존 사진 형식 또는 용량이 올바르지 않습니다.");
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match || match[2].length % 4 !== 0) throw new Error("기존 사진 형식이 올바르지 않습니다.");
  // Base64 is ~4/3 of binary size. Reject oversized payloads before decoding.
  if (match[2].length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4) throw new Error("기존 사진 용량이 너무 큽니다.");
  let bytes: Uint8Array;
  try {
    const decoded = atob(match[2]);
    bytes = Uint8Array.from(decoded, char => char.charCodeAt(0));
    if (btoa(decoded) !== match[2]) throw new Error("noncanonical");
  } catch { throw new Error("기존 사진 데이터가 손상되었습니다."); }
  const blob = new Blob([Uint8Array.from(bytes).buffer], { type: match[1] });
  validatePhoto(blob);
  return blob;
}

/** Copy-only migration step: verify persisted bytes before returning the new reference.
 * The caller must keep the original inline photo until its own snapshot transaction succeeds. */
export async function copyLegacyPhotoToNativeStore(dataUrl: string): Promise<string> {
  const original = decodeLegacyPhotoDataUrl(dataUrl);
  // Apply the same conservative quota preflight as batch staging. If the
  // browser reports insufficient space, leave the legacy inline photo alone.
  const capacity = await assessPhotoBytesCapacity(1, original.size);
  if (capacity.capacity === "insufficient")
    throw new Error("사진 이전을 위한 저장공간이 부족합니다. 기존 사진은 유지됩니다.");
  const id = await saveNativePhoto(original);
  const persisted = await readNativePhoto(id);
  if (persisted.type !== original.type || persisted.size !== original.size)
    throw new Error("이전한 사진 검증에 실패했습니다. 기존 사진은 유지하세요.");
  const [source, target] = await Promise.all([original.arrayBuffer(), persisted.arrayBuffer()]);
  const a = new Uint8Array(source), b = new Uint8Array(target);
  if (a.some((byte, index) => byte !== b[index]))
    throw new Error("이전한 사진 검증에 실패했습니다. 기존 사진은 유지하세요.");
  return id;
}

/** Stage photo copies for a snapshot without modifying bottles or their inline URLs.
 * Consumers must not replace the source snapshot until backup/export semantics are preserved. */
export async function stageLegacyBottlePhotos(
  bottles: ReadonlyArray<{ id: string; bottleImageUrl?: string; originalBottleImageUrl?: string }>
): Promise<Array<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; photoId: string }>> {
  // Validate every candidate before the first write. A corrupt later bottle must
  // not leave earlier photos partially staged in the independent database.
  if (!Array.isArray(bottles))
    throw new Error("사진 이전 입력 형식이 올바르지 않습니다.");
  const candidates: Array<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; dataUrl: string }> = [];
  const seen = new Set<string>();
  for (const bottle of bottles) {
    // Capture the identifier once: a mutable getter must not redirect staged
    // photos to another bottle after duplicate validation.
    const bottleId = bottle?.id;
    if (typeof bottleId !== "string" || !bottleId.trim() || seen.has(bottleId)) throw new Error("중복되거나 누락된 병 식별자입니다. 사진 이전을 중단했습니다.");
    seen.add(bottleId);
    for (const field of ["bottleImageUrl", "originalBottleImageUrl"] as const) {
      const value = bottle[field];
      // Null/undefined are valid empty legacy fields, but malformed values must
      // not be silently omitted from a future photo migration.
      if (value != null && typeof value !== "string")
        throw new Error("사진 필드 형식이 올바르지 않습니다. 기존 데이터를 유지하세요.");
      if (typeof value === "string" && /^data:/i.test(value)) {
        // Decode once below, after collecting all candidates, before any write.
        candidates.push({ bottleId, field, dataUrl: value });
      }
    }
  }
  // Decode all candidates before opening a write transaction. IndexedDB commits
  // the entire batch or none of it, including quota/constraint failures.
  const decoded = candidates.map(candidate => ({ ...candidate, blob: decodeLegacyPhotoDataUrl(candidate.dataUrl), photoId: crypto.randomUUID() }));
  // Reject a failed or duplicated UUID generator before starting the transaction.
  // Otherwise a collision can abort the whole batch with an opaque ConstraintError.
  const generatedIds = new Set<string>();
  for (const item of decoded) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(item.photoId) || generatedIds.has(item.photoId))
      throw new Error("사진 참조 생성에 실패했습니다. 기존 사진은 유지됩니다.");
    generatedIds.add(item.photoId);
  }
  if (decoded.length === 0) return [];
  // Refuse a clearly insufficient quota before opening the write transaction.
  // Unknown estimates remain advisory; the original inline snapshot is untouched.
  // Use the already decoded, snapshotted candidates for the quota check.
  // Reading caller-owned bottle fields again can produce a different estimate
  // if a getter changes between passes, and wastes work on large Base64 photos.
  const totalBytes = decoded.reduce((sum, item) => {
    if (!Number.isSafeInteger(sum + item.blob.size)) throw new Error("사진 총용량을 안전하게 계산할 수 없습니다.");
    return sum + item.blob.size;
  }, 0);
  const capacity = await assessPhotoBytesCapacity(decoded.length, totalBytes);
  if (capacity.capacity === "insufficient")
    throw new Error("사진 이전을 위한 저장공간이 부족합니다. 기존 사진은 유지됩니다.");
  const db = await openPhotoDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (const item of decoded) store.add(item.blob, item.photoId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("사진 일괄 저장 실패"));
      tx.onabort = () => reject(tx.error ?? new Error("사진 일괄 저장 중단"));
    });
  } finally { db.close(); }
  // A committed write is not enough: verify every persisted image before handing
  // references to a future snapshot migration. Never modify the source snapshot.
  for (const item of decoded) {
    const persisted = await readNativePhoto(item.photoId);
    if (persisted.type !== item.blob.type || persisted.size !== item.blob.size)
      throw new Error("이전한 사진 검증에 실패했습니다. 기존 사진은 유지하세요.");
    const [source, target] = await Promise.all([item.blob.arrayBuffer(), persisted.arrayBuffer()]);
    const a = new Uint8Array(source), b = new Uint8Array(target);
    if (a.some((byte, index) => byte !== b[index]))
      throw new Error("이전한 사진 검증에 실패했습니다. 기존 사진은 유지하세요.");
  }
  const staged: Array<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; photoId: string }> =
    decoded.map(({ bottleId, field, photoId }) => ({ bottleId, field, photoId }));
  return staged;
}

/** Read-only guard for a future snapshot reference switch. Reject stale or
 * incomplete staged manifests; the caller still owns backup compatibility. */
export function validateStagedPhotoManifest(
  bottles: ReadonlyArray<{ id: string; bottleImageUrl?: string; originalBottleImageUrl?: string }>,
  staged: ReadonlyArray<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; photoId: string }>
): void {
  // Reject malformed containers before iterating: an invalid manifest must
  // never be mistaken for an empty or verified photo migration.
  if (!Array.isArray(bottles) || !Array.isArray(staged))
    throw new Error("사진 이전 입력 형식이 올바르지 않습니다.");
  const expected = new Set<string>();
  const bottleIds = new Set<string>();
  for (const bottle of bottles) {
    // Snapshot the caller-owned ID once; a changing getter must not redirect
    // manifest matching after duplicate validation.
    const bottleId = bottle?.id;
    if (typeof bottleId !== "string" || !bottleId.trim() || bottleIds.has(bottleId)) throw new Error("병 식별자가 중복되거나 누락되었습니다.");
    bottleIds.add(bottleId);
    for (const field of ["bottleImageUrl", "originalBottleImageUrl"] as const) {
      const value = bottle[field];
      if (value != null && typeof value !== "string")
        throw new Error("사진 필드 형식이 올바르지 않습니다. 기존 데이터를 유지하세요.");
      if (typeof value === "string" && /^data:/i.test(value)) {
        // Decode the value already read; a getter must not swap the image mid-validation.
        decodeLegacyPhotoDataUrl(value);
        expected.add(JSON.stringify([bottleId, field]));
      }
    }
  }
  const seen = new Set<string>();
  const seenPhotoIds = new Set<string>();
  for (const item of staged) {
    if (!item || typeof item !== "object")
      throw new Error("사진 이전 참조 목록 형식이 올바르지 않습니다.");
    // Snapshot each caller-owned property once: getters must not substitute a
    // different ID between validation and duplicate detection.
    const { bottleId, field, photoId } = item;
    if (typeof bottleId !== "string" ||
        (field !== "bottleImageUrl" && field !== "originalBottleImageUrl") ||
        typeof photoId !== "string")
      throw new Error("사진 이전 참조 목록 형식이 올바르지 않습니다.");
    const key = JSON.stringify([bottleId, field]);
    // Each source field must own its staged copy. Aliased IDs can make a later
    // photo replacement silently change another bottle during migration.
    if (!expected.has(key) || seen.has(key) || seenPhotoIds.has(photoId) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(photoId))
      throw new Error("사진 이전 참조 목록이 원본과 일치하지 않습니다.");
    seen.add(key);
    seenPhotoIds.add(photoId);
  }
  if (seen.size !== expected.size) throw new Error("일부 사진 이전 참조가 누락되었습니다.");
}

/** Read-only verification before any future snapshot reference switch.
 * A syntactically valid manifest alone cannot prove the blobs still exist or match. */
export async function verifyStagedPhotoManifest(
  bottles: ReadonlyArray<{ id: string; bottleImageUrl?: string; originalBottleImageUrl?: string }>,
  staged: ReadonlyArray<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; photoId: string }>
): Promise<void> {
  // Freeze caller-owned inputs before the first asynchronous IndexedDB read.
  // A live edit must not turn verification into a mixture of two snapshots.
  // Validate container shape before copying fields: null entries must produce
  // the same explicit data-protection error as malformed identifiers.
  if (!Array.isArray(bottles) || !Array.isArray(staged))
    throw new Error("사진 이전 입력 형식이 올바르지 않습니다.");
  const snapshot = bottles.map(bottle => {
    if (!bottle || typeof bottle !== "object")
      throw new Error("병 식별자가 중복되거나 누락되었습니다.");
    return {
      id: bottle.id,
      bottleImageUrl: bottle.bottleImageUrl,
      originalBottleImageUrl: bottle.originalBottleImageUrl
    };
  });
  const manifest = staged.map(item => {
    if (!item || typeof item !== "object")
      throw new Error("사진 이전 참조 목록 형식이 올바르지 않습니다.");
    return { bottleId: item.bottleId, field: item.field, photoId: item.photoId };
  });
  validateStagedPhotoManifest(snapshot, manifest);
  const originals = new Map(snapshot.map(bottle => [bottle.id, bottle]));
  for (const item of manifest) {
    const originalBottle = originals.get(item.bottleId);
    // Explicitly narrow the manifest field for TypeScript and reject unknown keys
    // through validateStagedPhotoManifest before reading persisted photo bytes.
    const dataUrl = item.field === "bottleImageUrl"
      ? originalBottle?.bottleImageUrl
      : originalBottle?.originalBottleImageUrl;
    if (!dataUrl) throw new Error("사진 이전 원본을 찾을 수 없습니다.");
    const original = decodeLegacyPhotoDataUrl(dataUrl);
    const persisted = await readNativePhoto(item.photoId);
    if (original.type !== persisted.type || original.size !== persisted.size)
      throw new Error("이전 사진이 원본과 일치하지 않습니다.");
    const [a, b] = await Promise.all([original.arrayBuffer(), persisted.arrayBuffer()]);
    const source = new Uint8Array(a), target = new Uint8Array(b);
    if (source.some((byte, index) => byte !== target[index]))
      throw new Error("이전 사진이 원본과 일치하지 않습니다.");
  }
}


/** Rehydrate an independently stored photo into the legacy JSON backup format.
 * This is read-only: no snapshot fields or stored blobs are changed. */
export async function exportNativePhotoDataUrl(id: string): Promise<string> {
  const blob = await readNativePhoto(id);
  const encoded = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string"
      ? resolve(reader.result)
      : reject(new Error("사진 백업 인코딩에 실패했습니다."));
    reader.onerror = () => reject(reader.error ?? new Error("사진 백업 인코딩에 실패했습니다."));
    reader.onabort = () => reject(new Error("사진 백업 인코딩이 중단되었습니다."));
    reader.readAsDataURL(blob);
  });
  // Validate the exported representation, including the actual decoded bytes.
  const roundtrip = decodeLegacyPhotoDataUrl(encoded);
  if (roundtrip.type !== blob.type || roundtrip.size !== blob.size)
    throw new Error("사진 백업 검증에 실패했습니다.");
  const [source, target] = await Promise.all([blob.arrayBuffer(), roundtrip.arrayBuffer()]);
  const a = new Uint8Array(source), b = new Uint8Array(target);
  if (a.some((byte, index) => byte !== b[index]))
    throw new Error("사진 백업 검증에 실패했습니다.");
  return encoded;
}


/** Build a legacy-compatible export copy from verified staged photos.
 * Never mutates the original bottles, saved snapshot, or photo database.
 * If any staged photo is missing or corrupt, no partial export is returned. */
export async function createLegacyPhotoBackupCopy<T extends {
  id: string; bottleImageUrl?: string; originalBottleImageUrl?: string
}>(
  bottles: ReadonlyArray<T>,
  staged: ReadonlyArray<{ bottleId: string; field: "bottleImageUrl" | "originalBottleImageUrl"; photoId: string }>
): Promise<T[]> {
  // Capture one immutable-in-practice export snapshot before the first await.
  // Live bottle edits during IndexedDB reads must not produce a mixed backup.
  // Backup copies must not share nested journal/metadata objects with live data.
  // A malformed export must fail before cloning or reading any photo records.
  // In particular, null bottle entries should never trigger an incidental
  // structuredClone/property-access exception during backup creation.
  if (!Array.isArray(bottles) || !Array.isArray(staged))
    throw new Error("사진 백업 입력 형식이 올바르지 않습니다.");
  for (const bottle of bottles) {
    if (!bottle || typeof bottle !== "object")
      throw new Error("병 식별자가 중복되거나 누락되었습니다.");
  }
  for (const item of staged) {
    if (!item || typeof item !== "object")
      throw new Error("사진 이전 참조 목록 형식이 올바르지 않습니다.");
  }
  const copies = bottles.map(bottle => structuredClone(bottle));
  // The manifest is caller-owned too: freeze its values before the first await.
  // Otherwise an in-flight edit can redirect a verified backup to another blob.
  const manifest = staged.map(item => ({ ...item }));
  await verifyStagedPhotoManifest(copies, manifest);
  const indices = new Map(copies.map((bottle, index) => [bottle.id, index]));
  for (const item of manifest) {
    const index = indices.get(item.bottleId);
    if (index === undefined) throw new Error("사진 백업 대상 병을 찾을 수 없습니다.");
    const exported = await exportNativePhotoDataUrl(item.photoId);
    // The stored blob may change after manifest verification but before export.
    // Compare the actual exported bytes with the snapshotted legacy source.
    // Never return a backup that silently substitutes a different photograph.
    const original = copies[index][item.field];
    if (typeof original !== "string" || exported !== original)
      throw new Error("사진 백업 중 원본과 저장소 사진이 달라졌습니다.");
    copies[index][item.field] = exported;
  }
  return copies;
}

async function assessPhotoBytesCapacity(
  photoCount: number, totalBytes: number
): Promise<{ photoCount: number; totalBytes: number; capacity: "sufficient" | "insufficient" | "unknown" }> {
  const estimate = { photoCount, totalBytes };
  if (photoCount === 0) return { ...estimate, capacity: "sufficient" };
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate)
      return { ...estimate, capacity: "unknown" };
    const { usage, quota } = await navigator.storage.estimate();
    if (typeof usage !== "number" || typeof quota !== "number" ||
        !Number.isSafeInteger(usage) || !Number.isSafeInteger(quota) || usage < 0 || quota <= 0 || usage > quota)
      return { ...estimate, capacity: "unknown" };
    return { ...estimate, capacity: Math.floor((quota - usage) / 2) >= totalBytes ? "sufficient" : "insufficient" };
  } catch {
    return { ...estimate, capacity: "unknown" };
  }
}

/** Read-only storage preflight. Quota estimates are advisory, never permission to
 * delete photos or replace the legacy snapshot. Unknown capacity is explicit. */
export async function assessLegacyPhotoMigrationCapacity(
  bottles: ReadonlyArray<{ id: string; bottleImageUrl?: string; originalBottleImageUrl?: string }>
): Promise<{ photoCount: number; totalBytes: number; capacity: "sufficient" | "insufficient" | "unknown" }> {
  const estimate = estimateLegacyPhotoMigration(bottles);
  return assessPhotoBytesCapacity(estimate.photoCount, estimate.totalBytes);
}

/** Preview the legacy photo migration without allocating IndexedDB records.
 * A bad image rejects the whole estimate; source snapshots remain untouched. */
export function estimateLegacyPhotoMigration(
  bottles: ReadonlyArray<{ id: string; bottleImageUrl?: string; originalBottleImageUrl?: string }>
): { photoCount: number; totalBytes: number } {
  if (!Array.isArray(bottles))
    throw new Error("사진 이전 입력 형식이 올바르지 않습니다.");
  const ids = new Set<string>();
  let photoCount = 0;
  let totalBytes = 0;
  for (const bottle of bottles) {
    // Capture caller-owned identifiers once, as in staging and manifest checks.
    // A changing getter must not evade duplicate detection during preflight.
    const bottleId = bottle?.id;
    if (typeof bottleId !== "string" || !bottleId.trim() || ids.has(bottleId))
      throw new Error("중복되거나 누락된 병 식별자입니다.");
    ids.add(bottleId);
    for (const field of ["bottleImageUrl", "originalBottleImageUrl"] as const) {
      const value = bottle[field];
      if (value == null) continue;
      if (typeof value !== "string") throw new Error("사진 필드 형식이 올바르지 않습니다.");
      if (!/^data:/i.test(value)) continue;
      const photo = decodeLegacyPhotoDataUrl(value);
      // Never report a rounded byte count as an exact migration requirement.
      // An unsafe aggregate could incorrectly approve a storage preflight.
      if (!Number.isSafeInteger(totalBytes + photo.size))
        throw new Error("사진 총용량을 안전하게 계산할 수 없습니다.");
      if (!Number.isSafeInteger(photoCount + 1))
        throw new Error("사진 개수를 안전하게 계산할 수 없습니다.");
      photoCount += 1;
      totalBytes += photo.size;
    }
  }
  return { photoCount, totalBytes };
}

/** Read-only storage diagnostics for quota and migration planning.
 * Never deletes, rewrites, or decodes existing photo records. */
export async function inspectNativePhotoStorage(): Promise<{ photoCount: number; totalBytes: number }> {
  const db = await openPhotoDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const request = tx.objectStore(STORE).openCursor();
      let photoCount = 0;
      let totalBytes = 0;
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return;
        // A blob under an invalid key cannot be referenced safely by readNativePhoto.
        // Report it as corruption rather than counting it as a healthy photo.
        try {
          if (typeof cursor.key !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(cursor.key))
            throw new Error("Invalid photo record key");
          validatePhoto(cursor.value);
        }
        catch {
          reject(new Error("사진 저장소에 손상되거나 지원하지 않는 사진 기록이 있습니다."));
          return;
        }
        // Diagnostics must not return rounded counts for very large stores.
        // Keep every stored record untouched when an exact total is impossible.
        if (!Number.isSafeInteger(photoCount + 1) ||
            !Number.isSafeInteger(totalBytes + cursor.value.size)) {
          reject(new Error("사진 저장소 용량을 안전하게 계산할 수 없습니다."));
          return;
        }
        photoCount += 1;
        totalBytes += cursor.value.size;
        cursor.continue();
      };
      tx.oncomplete = () => resolve({ photoCount, totalBytes });
      tx.onerror = () => reject(tx.error ?? new Error("사진 저장소 조회 실패"));
      tx.onabort = () => reject(tx.error ?? new Error("사진 저장소 조회 중단"));
      request.onerror = () => reject(request.error ?? new Error("사진 저장소 조회 실패"));
    });
  } finally { db.close(); }
}

/** Stable, content-derived references for live cabinet records. The full SHA-256
 * is retained in the snapshot, while the UUID-shaped key permits sharing the
 * existing photo store. A collision or damaged blob is never overwritten. */
export type NativePhotoReference = { photoId: string; digest: string };
function photoKey(digest: string, alternate = false): string {
  const h = alternate ? digest.slice(32) : digest.slice(0, 32);
  return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-" +
    ((parseInt(h[16], 16) & 3) | 8).toString(16) + h.slice(17, 20) + "-" + h.slice(20);
}
async function digestPhotoUrl(url: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(url));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
export function isNativePhotoReference(value: unknown): value is NativePhotoReference {
  if (!value || typeof value !== "object") return false;
  const ref = value as NativePhotoReference;
  return typeof ref.digest === "string" && /^[0-9a-f]{64}$/.test(ref.digest) &&
    typeof ref.photoId === "string" && (ref.photoId === photoKey(ref.digest) || ref.photoId === photoKey(ref.digest, true));
}

function encodePhotoBlob(blob: Blob): Promise<string> {
  validatePhoto(blob);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("사진 읽기에 실패했습니다."));
    reader.onerror = () => reject(reader.error ?? new Error("사진 읽기에 실패했습니다."));
    reader.onabort = () => reject(new Error("사진 읽기가 중단되었습니다."));
    reader.readAsDataURL(blob);
  });
}

/** Batch rehydration verifies every full content digest and never returns a
 * partial result when a referenced image is missing or altered. */
export async function readReferencedNativePhotos(refs: ReadonlyArray<NativePhotoReference>): Promise<Map<string, string>> {
  const distinct = new Map<string, NativePhotoReference>();
  for (const ref of refs) {
    if (!isNativePhotoReference(ref)) throw new Error("사진 참조가 손상되었습니다.");
    const existing = distinct.get(ref.photoId);
    if (existing && existing.digest !== ref.digest) throw new Error("사진 참조가 충돌했습니다.");
    distinct.set(ref.photoId, { ...ref });
  }
  if (!distinct.size) return new Map();
  const db = await openPhotoDB();
  let blobs: Map<string, Blob>;
  try {
    blobs = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const requests = [...distinct].map(([id]) => ({ id, request: store.get(id) }));
      tx.oncomplete = () => {
        try {
          const result = new Map<string, Blob>();
          for (const { id, request } of requests) {
            validatePhoto(request.result);
            result.set(id, request.result);
          }
          resolve(result);
        } catch { reject(new Error("참조된 사진이 없거나 손상되었습니다. 기존 저장본을 보호합니다.")); }
      };
      tx.onerror = () => reject(tx.error ?? new Error("사진 읽기에 실패했습니다."));
      tx.onabort = () => reject(tx.error ?? new Error("사진 읽기가 중단되었습니다."));
    });
  } finally { db.close(); }
  const result = new Map<string, string>();
  for (const [id, blob] of blobs) {
    const url = await encodePhotoBlob(blob);
    if (await digestPhotoUrl(url) !== distinct.get(id)!.digest)
      throw new Error("저장된 사진의 내용이 참조와 일치하지 않습니다. 기존 저장본을 보호합니다.");
    result.set(id, url);
  }
  return result;
}

/** Ensure immutable blobs before publishing a new reference snapshot.
 * Existing content is reused across bottles, edits, and retries. Failed
 * snapshot publication may leave an unreferenced copy; nothing is deleted. */
export async function ensureReferencedNativePhotos(
  urls: ReadonlyArray<string>, recoverDamaged = false
): Promise<Map<string, NativePhotoReference>> {
  const candidates: Array<{ url: string; blob: Blob; digest: string; primary: string; alternate: string }> = [];
  // Decode every source before writing so one invalid photo cannot cause partial staging.
  for (const url of new Set(urls)) {
    const blob = decodeLegacyPhotoDataUrl(url);
    const digest = await digestPhotoUrl(url);
    candidates.push({ url, blob, digest, primary: photoKey(digest), alternate: photoKey(digest, true) });
  }
  const byUrl = new Map<string, NativePhotoReference>();
  const byId = new Map<string, { ref: NativePhotoReference; blob: Blob }>();
  if (!candidates.length) return byUrl;
  const db = await openPhotoDB();
  try {
    // Read both deterministic slots. The second slot is written only during
    // explicit backup recovery if the primary is damaged; normal edits can
    // subsequently reuse that verified alternate without overwriting damage.
    const keys = [...new Set(candidates.flatMap(item => [item.primary, item.alternate]))];
    const existing = await new Promise<Map<string, unknown>>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const requests = keys.map(id => ({ id, key: store.getKey(id), value: store.get(id) }));
      tx.oncomplete = () => resolve(new Map(requests.filter(item => item.key.result !== undefined).map(item => [item.id, item.value.result])));
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    const values = new Map<string, string | undefined>();
    for (const [key, blob] of existing) {
      try { values.set(key, await encodePhotoBlob(blob as Blob)); }
      catch { values.set(key, undefined); }
    }
    for (const item of candidates) {
      let id: string;
      if (values.get(item.primary) === item.url) id = item.primary;
      else if (values.get(item.alternate) === item.url) id = item.alternate;
      else if (!existing.has(item.primary)) id = item.primary;
      else if (recoverDamaged && !existing.has(item.alternate)) id = item.alternate;
      else throw new Error("저장된 사진이 손상되었습니다. 외부 백업에서 명시적으로 복구해 주세요.");
      const ref = { photoId: id, digest: item.digest };
      const collision = byId.get(id);
      if (collision && collision.ref.digest !== item.digest) throw new Error("사진 참조가 충돌했습니다.");
      byId.set(id, { ref, blob: item.blob });
      byUrl.set(item.url, ref);
    }
    const missing = [...byId.keys()].filter(id => !existing.has(id));
    const capacity = await assessPhotoBytesCapacity(missing.length, missing.reduce((sum, id) => sum + byId.get(id)!.blob.size, 0));
    if (capacity.capacity === "insufficient") throw new Error("사진 저장공간이 부족합니다. 기존 데이터는 유지됩니다.");
    if (missing.length) await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      for (const id of missing) {
        const request = store.getKey(id);
        // Another tab may have added the same blob while we estimated capacity.
        // Only insert absent keys; verify all bytes after the transaction.
        request.onsuccess = () => { if (request.result === undefined) store.add(byId.get(id)!.blob, id); };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("사진 저장에 실패했습니다."));
      tx.onabort = () => reject(tx.error ?? new Error("사진 저장이 중단되었습니다."));
    });
  } finally { db.close(); }
  const verified = await readReferencedNativePhotos([...byId.values()].map(item => item.ref));
  for (const [url, ref] of byUrl) if (verified.get(ref.photoId) !== url)
    throw new Error("사진 복사 검증에 실패했습니다. 기존 데이터는 유지됩니다.");
  return byUrl;
}

export type CleanupCandidate = { id: string; digest: string; bytes: number };

/** Only the primary content-addressed blobs created by the live snapshot
 * codec are eligible. Random legacy keys, alternate recovery blobs, invalid
 * records and damaged bytes are never deletion candidates. Caller must hold
 * the exclusive cabinet photo lock and supply all verified snapshot refs. */
export async function findUnusedNativePhotos(referenced: ReadonlySet<string>): Promise<{ candidates: CleanupCandidate[]; protectedCount: number }> {
  const db = await openPhotoDB();
  let entries: Array<{id: IDBValidKey; blob: unknown}>;
  try {
    entries = await new Promise((resolve, reject) => {
      const tx=db.transaction(STORE,"readonly"), req=tx.objectStore(STORE).openCursor();
      const results: Array<{id: IDBValidKey; blob: unknown}>=[];
      req.onsuccess=()=>{const c=req.result;if(c){results.push({id:c.key,blob:c.value});c.continue();}};
      tx.oncomplete=()=>resolve(results);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  } finally {db.close();}
  const candidates:CleanupCandidate[]=[];
  for(const {id,blob} of entries) {
    if(typeof id!=="string"||referenced.has(id)||!(blob instanceof Blob)||blob.size>270000)continue;
    try {
      const digest=await digestPhotoUrl(await encodePhotoBlob(blob));
      if(id===photoKey(digest))candidates.push({id,digest,bytes:blob.size});
    } catch { /* Keep unverifiable bytes. */ }
  }
  candidates.sort((a,b)=>a.id.localeCompare(b.id));
  return {candidates,protectedCount:entries.length-candidates.length};
}

/** Delete only the exact previously validated set in one transaction. No
 * writes to snapshot metadata, and no partial deletions on transaction abort. */
export async function removeVerifiedUnusedPhotos(candidates: CleanupCandidate[]):Promise<number> {
  if(!candidates.length)return 0;
  const db=await openPhotoDB();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,"readwrite"),store=tx.objectStore(STORE);
      const requests=candidates.map(item=>({item,request:store.get(item.id)}));
      for(const {item,request} of requests)request.onsuccess=()=>{
        const blob=request.result;
        if(!(blob instanceof Blob)||blob.size!==item.bytes){tx.abort();return;}
        store.delete(item.id);
      };
      tx.oncomplete=()=>resolve(candidates.reduce((n,c)=>n+c.bytes,0));
      tx.onerror=()=>reject(tx.error??new Error("사진 정리에 실패했습니다."));
      tx.onabort=()=>reject(tx.error??new Error("사진이 변경되어 정리를 중단했습니다."));
    });
  }finally{db.close();}
}
