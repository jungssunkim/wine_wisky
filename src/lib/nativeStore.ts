import { findUnusedNativePhotos, removeVerifiedUnusedPhotos, type CleanupCandidate } from "./nativePhotoStore";
import { serializeBackup } from "./cabinetData";
import { countInlinePhotos, decodeNativeSnapshot, encodeNativeSnapshot, validateSnapshot, validateSplitSnapshot, type StoredCabinet, type CabinetDiskRecord } from "./nativeSnapshotCodec";
export { validateSnapshot, type StoredCabinet } from "./nativeSnapshotCodec";

const NAME = "cabinet-native-v2", STORE = "snapshots";
const RECOVERY_KEY_PATTERN = /^unreadable-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIGRATION_KEY_PATTERN = /^photo-migration-original-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONFLICT = "다른 화면에서 데이터가 변경됐습니다. 앱을 다시 실행해 주세요.";
const INVALID_CURRENT = "현재 저장본이 손상되어 저장을 중단했습니다. 원본을 보호하고 있습니다.";
const INVALID_PREVIOUS = "이전 저장본이 손상되어 저장을 중단했습니다. 원본을 보호하고 있습니다.";

// Snapshot writers may stage concurrently (existing CAS chooses a winner).
// Cleanup is exclusive across tabs and covers both databases from scan to delete.
// A runtime without Web Locks can still save, but cannot delete any photo.
const PHOTO_LOCK = "cabinet-photo-snapshot-v1";
async function withPhotoAccess<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks?.request ? await navigator.locks.request(PHOTO_LOCK,{mode:"shared"},work) : work();
}
async function withPhotoCleanup<T>(work: () => Promise<T>): Promise<T> {
  if(!navigator.locks?.request) return Promise.reject(new Error("이 기기는 안전한 사진 정리 잠금을 지원하지 않습니다."));
  return await navigator.locks.request(PHOTO_LOCK,{mode:"exclusive",ifAvailable:true},lock=>{
    if(!lock) throw new Error("다른 화면에서 술장 데이터를 사용 중입니다. 나중에 다시 점검해 주세요.");
    return work();
  });
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    let blocked = false;
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onerror = () => reject(req.error);
    req.onblocked = () => { blocked = true; reject(new Error("저장소 사용 중")); };
    req.onsuccess = () => {
      const db = req.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

type RawState = { current: unknown; previous: unknown; keys: IDBValidKey[] };

async function readState(): Promise<RawState> {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly"), store = tx.objectStore(STORE);
      const current = store.get("current"), previous = store.get("previous"), keys = store.getAllKeys();
      tx.oncomplete = () => resolve({ current: current.result, previous: previous.result, keys: keys.result });
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function readRecord(key: string): Promise<unknown> {
  const db = await openDB();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly"), req = tx.objectStore(STORE).get(key);
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

/** Compare plain structured-clone data without depending on property order.
 * An unexpected object type or cyclic/deep damaged record fails closed. The
 * domain comparison tolerates omitted optional fields after photo hydration. */
function sameData(a: unknown, b: unknown, optional = false, depth = 0): boolean {
  if (Object.is(a, b)) return true;
  if (depth > 100 || !a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a) && (a.length !== (b as unknown[]).length)) return false;
  if (!Array.isArray(a) && (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype)) return false;
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  const keys = (o: Record<string, unknown>) => Object.keys(o).filter(k => !optional || o[k] !== undefined).sort();
  const kx = keys(x), ky = keys(y);
  return kx.length === ky.length && kx.every((k, i) => k === ky[i] && sameData(x[k], y[k], optional, depth + 1));
}

async function decodeOptional(raw: unknown): Promise<StoredCabinet | undefined> {
  return raw === undefined ? undefined : decodeNativeSnapshot(raw);
}

function assertBackupReady(snapshot: StoredCabinet, message: string) {
  try { serializeBackup(snapshot.bottles); }
  catch { throw new Error(message); }
}

async function validateExisting(state: RawState, expected: StoredCabinet | undefined) {
  let current: StoredCabinet | undefined;
  try { current = await decodeOptional(state.current); }
  catch { throw new Error(INVALID_CURRENT); }
  if (!sameData(current, expected, true)) throw new Error(CONFLICT);
  if (!current) {
    // No current record may be initialized while any prior/unknown recovery
    // data exists, including a record explicitly stored as undefined.
    if (state.keys.length) throw new Error(CONFLICT);
    return;
  }
  if (state.keys.includes("previous")) {
    try {
      const previous = await decodeOptional(state.previous);
      if (!previous) throw new Error("Missing previous");
      assertBackupReady(previous, INVALID_PREVIOUS);
    } catch { throw new Error(INVALID_PREVIOUS); }
  }
  assertBackupReady(current, "현재 저장본이 JSON 백업 제한을 초과하여 이전 정상 백업을 보호합니다. 원본을 먼저 별도 보관해 주세요.");
}

/** All metadata publication and archive rotation happen in one transaction.
 * The independent immutable photos have already been written and verified.
 * We recheck original records in the write transaction, so a concurrent
 * update while photos were copied cannot be silently overwritten. */
async function publish(
  before: RawState, next: CabinetDiskRecord, options: { rotatePrevious?: boolean; archive?: { key: string; value: unknown }; archivePrevious?: { key: string; value: unknown } } = {}
): Promise<void> {
  const db = await openDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite"), store = tx.objectStore(STORE);
      const current = store.get("current"), previous = store.get("previous"), keys = store.getAllKeys();
      let conflict = false;
      keys.onsuccess = () => {
        try {
          if (!sameData(current.result, before.current) || !sameData(previous.result, before.previous) || !sameData(keys.result, before.keys)) {
            conflict = true; tx.abort(); return;
          }
          if (options.archive) store.add(options.archive.value, options.archive.key);
          if (options.archivePrevious) {
            store.add(options.archivePrevious.value, options.archivePrevious.key);
            // Explicit recovery archives a damaged previous record verbatim
            // before establishing a usable previous checkpoint.
            store.put(next, "previous");
          }
          if (options.rotatePrevious && before.current !== undefined) store.put(before.current, "previous");
          if (before.current === undefined) store.add(next, "current");
          else store.put(next, "current");
        } catch { tx.abort(); }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("저장 실패"));
      tx.onabort = () => reject(conflict ? new Error(CONFLICT) : tx.error ?? new Error("저장을 중단했습니다. 기존 데이터는 유지됩니다."));
    });
  } finally { db.close(); }
}

export async function readNativeSnapshot(): Promise<StoredCabinet | undefined> {
  return withPhotoAccess(async()=>decodeOptional(await readRecord("current")));
}

/** Read-only recovery candidate. Never silently replace a corrupt current snapshot. */
export async function readPreviousNativeSnapshot(): Promise<StoredCabinet | undefined> {
  return withPhotoAccess(async()=>decodeOptional(await readRecord("previous")));
}

function migrationArchive(value: StoredCabinet) {
  return { key: "photo-migration-original-" + crypto.randomUUID(), value };
}

export async function writeNativeSnapshot(next: StoredCabinet, expected: StoredCabinet | undefined): Promise<void> {
  if (!validateSnapshot(next)) throw new Error("저장할 데이터가 올바르지 않습니다.");
  // Freeze caller-owned objects before any asynchronous storage operation.
  next = structuredClone(next);
  expected = expected === undefined ? undefined : structuredClone(expected);
  assertBackupReady(next, "JSON 백업으로 내보낼 수 없는 데이터입니다. 저장하지 않았으며 기존 기록은 유지됩니다.");
  return withPhotoAccess(async()=>{
  const before = await readState();
  await validateExisting(before, expected);
  const encoded = await encodeNativeSnapshot(next);
  const archive = encoded.version === 2 && validateSnapshot(before.current) && countInlinePhotos(before.current) > 0
    ? migrationArchive(before.current) : undefined;
  await publish(before, encoded, { rotatePrevious: true, archive });
  });
}

/** User-confirmed conversion of a legacy inline current record, without
 * changing its content or rotating its previous recovery record. */
export async function migrateNativeSnapshotPhotos(expected: StoredCabinet): Promise<number> {
  if (!validateSnapshot(expected)) throw new Error("이전할 데이터가 올바르지 않습니다.");
  expected = structuredClone(expected);
  return withPhotoAccess(async()=>{
  const before = await readState();
  await validateExisting(before, expected);
  if (!validateSnapshot(before.current)) return 0;
  const count = countInlinePhotos(before.current);
  if (!count) return 0;
  const encoded = await encodeNativeSnapshot(before.current);
  if (encoded.version !== 2) throw new Error("사진 분리 저장 검증에 실패했습니다.");
  await publish(before, encoded, { archive: migrationArchive(before.current) });
  return count;
  });
}

/** Explicit user-confirmed restore only. Keep the unreadable current record
 * intact in a separate slot; if referenced photos are missing, also preserve
 * their metadata and any surviving immutable photo blobs. */
export async function restoreBlockedNativeSnapshot(next: StoredCabinet): Promise<void> {
  if (!validateSnapshot(next)) throw new Error("복원 파일이 올바르지 않습니다.");
  next = structuredClone(next);
  assertBackupReady(next, "JSON 백업으로 내보낼 수 없는 복원 데이터입니다. 원본은 유지됩니다.");
  return withPhotoAccess(async()=>{
  const before = await readState();
  if (before.current !== undefined) {
    const current = await decodeNativeSnapshot(before.current).catch(() => undefined);
    if (current) throw new Error("복원을 중단했습니다. 현재 저장본이 정상입니다.");
  } else {
    // Explicit restore is allowed only when a valid previous snapshot survives.
    const previous = await decodeOptional(before.previous).catch(() => undefined);
    if (before.keys.includes("current")) throw new Error("복원을 중단했습니다. 현재 저장본 상태를 확인할 수 없습니다.");
    if (!previous) {
      // The pre-migration copy is a second independently readable recovery source.
      const originals = await listNativeMigrationOriginals();
      if (!originals.some(item => item.backupReady)) throw new Error("복원을 중단했습니다. 정상 직전 저장본을 찾을 수 없습니다.");
    }
  }
  // Only the explicitly confirmed restore path may use a fresh alternate
  // immutable photo slot when a deterministic primary blob is damaged.
  const encoded = await encodeNativeSnapshot(next, true);
  const archive = before.current === undefined ? undefined : { key: "unreadable-" + crypto.randomUUID(), value: before.current };
  let archivePrevious: { key: string; value: unknown } | undefined;
  if (before.keys.includes("previous")) {
    try {
      const previous = await decodeOptional(before.previous);
      if (!previous) throw new Error("Missing previous");
      assertBackupReady(previous, INVALID_PREVIOUS);
    } catch {
      archivePrevious = { key: "unreadable-" + crypto.randomUUID(), value: before.previous };
    }
  }
  await publish(before, encoded, { archive, archivePrevious });
  });
}

/** List protected damaged snapshots without mutating the database. */
export async function listPreservedNativeRecoveryKeys(): Promise<string[]> {
  const { keys } = await readState();
  return keys.filter((key): key is string => typeof key === "string" && RECOVERY_KEY_PATTERN.test(key)).sort();
}

/** Read an archived damaged record for a manual export; never auto-restore it. */
export async function readPreservedNativeRecoveryRecord(key: string): Promise<unknown> {
  if (!RECOVERY_KEY_PATTERN.test(key)) throw new Error("복구 원본 키가 올바르지 않습니다.");
  const result = await readRecord(key);
  if (result === undefined) throw new Error("보관된 복구 원본을 찾을 수 없습니다.");
  return result;
}

/** Original copies are individually exportable, never auto-restored. */
export async function listNativeMigrationOriginals(): Promise<Array<{ key: string; bottleCount: number; photoCount: number; backupReady: boolean }>> {
  const { keys } = await readState();
  const originals = [];
  for (const key of keys) {
    if (typeof key !== "string" || !MIGRATION_KEY_PATTERN.test(key)) continue;
    const raw = await readRecord(key);
    if (!validateSnapshot(raw)) { originals.push({ key, bottleCount: 0, photoCount: 0, backupReady: false }); continue; }
    let backupReady = true;
    try { serializeBackup(raw.bottles); } catch { backupReady = false; }
    originals.push({ key, bottleCount: raw.bottles.length, photoCount: countInlinePhotos(raw), backupReady });
  }
  return originals;
}
export async function readNativeMigrationOriginal(key: string): Promise<StoredCabinet> {
  if (!MIGRATION_KEY_PATTERN.test(key)) throw new Error("사진 이전 원본 키가 올바르지 않습니다.");
  const raw = await readRecord(key);
  if (!validateSnapshot(raw)) throw new Error("사진 이전 원본을 읽을 수 없습니다.");
  assertBackupReady(raw, "사진 이전 원본을 JSON 백업으로 내보낼 수 없습니다.");
  return raw;
}

/** Read-only layout summary, distinct from verified storage health. */
export async function inspectNativePhotoLayout(): Promise<{ inlinePhotos: number; linkedPhotos: number; originalCount: number }> {
  const { current, keys } = await readState();
  return {
    inlinePhotos: validateSnapshot(current) ? countInlinePhotos(current) : 0,
    linkedPhotos: validateSplitSnapshot(current) ? current.photos.length : 0,
    originalCount: keys.filter(key => typeof key === "string" && MIGRATION_KEY_PATTERN.test(key)).length
  };
}

/** Read-only health summary for a recovery screen; never repairs or deletes records. */
export async function inspectNativeStorageHealth(): Promise<{current:"missing"|"valid"|"damaged";previous:"missing"|"valid"|"damaged";currentBackupReady:boolean;previousBackupReady:boolean;preservedCount:number}> {
  const state = await readState();
  async function assess(raw: unknown, key: string): Promise<{ status: "missing" | "valid" | "damaged"; ready: boolean }> {
    if (raw === undefined) return { status: state.keys.includes(key) ? "damaged" : "missing", ready: false };
    let decoded: StoredCabinet;
    try { decoded = await decodeNativeSnapshot(raw); }
    catch { return { status: "damaged", ready: false }; }
    try { serializeBackup(decoded.bottles); return { status: "valid", ready: true }; }
    catch { return { status: "valid", ready: false }; }
  }
  const [current, previous] = await Promise.all([assess(state.current, "current"), assess(state.previous, "previous")]);
  return {
    current: current.status, previous: previous.status, currentBackupReady: current.ready, previousBackupReady: previous.ready,
    preservedCount: state.keys.filter(key => typeof key === "string" && RECOVERY_KEY_PATTERN.test(key)).length
  };
}


export type PhotoCleanupPlan = { candidates: CleanupCandidate[]; bytes: number; protectedCount: number };

/** Read every record, including archives, as one snapshot transaction.
 * An unknown or unreadable record might contain references: fail closed. */
async function verifiedPhotoReferences(): Promise<Set<string>> {
  const db=await openDB();
  let entries: Array<{key: IDBValidKey; value: unknown}>;
  try {
    entries=await new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,"readonly"),req=tx.objectStore(STORE).openCursor();
      const result:Array<{key:IDBValidKey;value:unknown}>=[];
      req.onsuccess=()=>{const c=req.result;if(c){result.push({key:c.key,value:c.value});c.continue();}};
      tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
    });
  }finally{db.close();}
  if(!entries.some(e=>e.key==="current"))throw new Error("현재 저장본이 없어 사진 정리를 중단했습니다.");
  const refs = new Set<string>();
  for(const {key,value} of entries){
    if(typeof key!=="string"||!(key==="current"||key==="previous"||RECOVERY_KEY_PATTERN.test(key)||MIGRATION_KEY_PATTERN.test(key)))
      throw new Error("알 수 없는 저장본이 있어 사진 정리를 중단했습니다.");
    if(RECOVERY_KEY_PATTERN.test(key))throw new Error("읽지 못했던 복구 원본이 보존되어 있어 사진 정리를 중단했습니다.");
    try {
      const decoded=await decodeNativeSnapshot(value);
      serializeBackup(decoded.bottles);
      if(validateSplitSnapshot(value))for(const ref of value.photos)refs.add(ref.photoId);
    }catch{throw new Error("복구 또는 보존 저장본을 검증할 수 없어 사진 정리를 중단했습니다.");}
  }
  return refs;
}

async function buildPhotoCleanupPlan():Promise<PhotoCleanupPlan> {
  const refs=await verifiedPhotoReferences();
  const {candidates,protectedCount}=await findUnusedNativePhotos(refs);
  return {candidates,protectedCount,bytes:candidates.reduce((n,c)=>n+c.bytes,0)};
}

export function previewNativePhotoCleanup():Promise<PhotoCleanupPlan> {
  return withPhotoCleanup(buildPhotoCleanupPlan);
}

export function applyNativePhotoCleanup(plan:PhotoCleanupPlan):Promise<{count:number;bytes:number}> {
  const reviewed=structuredClone(plan);
  return withPhotoCleanup(async()=>{
    const actual=await buildPhotoCleanupPlan();
    if(!sameData(actual,reviewed))throw new Error("저장공간이 변경되었습니다. 다시 점검하고 확인해 주세요.");
    const bytes=await removeVerifiedUnusedPhotos(actual.candidates);
    return {count:actual.candidates.length,bytes};
  });
}
