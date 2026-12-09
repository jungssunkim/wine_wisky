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
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("사진 저장소 사용 중"));
    request.onsuccess = () => {
      const db = request.result;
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
  const id = crypto.randomUUID();
  const db = await openPhotoDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).add(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("사진 저장 실패"));
    });
    return id;
  } finally { db.close(); }
}
/** Missing photo references are explicit errors, never silently blank images. */
export async function readNativePhoto(id: string): Promise<Blob> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("올바르지 않은 사진 참조입니다.");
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
