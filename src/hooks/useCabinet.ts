import { preserveLegacyRecovery } from "../lib/legacyRecovery";
import { isNativeAndroid } from "../lib/nativeBridge";
import { useState, useEffect, useRef } from "react";
import { bottles as initialBottles } from "../data/mockBottles";
import { isBottle, isImportable, mergeBottles, MAX_BACKUP_BOTTLES } from "../lib/cabinetData";
import { readNativeSnapshot, readPreviousNativeSnapshot, listPreservedNativeRecoveryKeys, restoreBlockedNativeSnapshot, writeNativeSnapshot, migrateNativeSnapshotPhotos, validateSnapshot, type StoredCabinet } from "../lib/nativeStore";
import type { Bottle } from "../types";
import { isPackagedTestRecord } from "../lib/packagedTestRecords";

export const STORAGE_KEY = "wine-wisky:cabinet:v1";
export const RECOVERY_KEY = "wine-wisky:recovery:v1";
type Snapshot = { bottles: Bottle[]; error: string; blocked: boolean; raw: string | null | undefined };

function readCabinet(): Snapshot {
  let raw: string | null | undefined;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return { bottles: isNativeAndroid() ? [] : initialBottles, error: "", blocked: false, raw };
    const parsed = JSON.parse(raw);
    if (parsed?.version !== 1 || !Array.isArray(parsed.bottles) || parsed.bottles.length > MAX_BACKUP_BOTTLES || !parsed.bottles.every(isBottle)
      || new Set(parsed.bottles.map((b: Bottle) => b.id)).size !== parsed.bottles.length) throw new Error("Invalid cabinet");
    return { bottles: parsed.bottles.map((b:Bottle)=>({...b,shortName:b.shortName.trim()||b.name.trim()})), error: "", blocked: false, raw };
  } catch {
    return { bottles: isNativeAndroid() ? [] : initialBottles, error: "저장된 술장을 읽을 수 없습니다. 일반 변경은 저장하지 않습니다. 백업·복원에서 원본을 보관하거나 정상 백업으로 복구할 수 있어요.", blocked: true, raw };
  }
}

export function useCabinet() {
  const native=isNativeAndroid();
  const [snapshot,setSnapshot]=useState(readCabinet);
  const [loading,setLoading]=useState(native);
  const [saving,setSaving]=useState(false);
  const [recoveryBottles,setRecoveryBottles]=useState<Bottle[]>();
  const current=useRef<StoredCabinet>();
  const ready=useRef(false);
  const locked=useRef(false);
  useEffect(()=>{if(!native)return;let active=true;void(async()=>{try{
    let data=await readNativeSnapshot();
    if(!data){const previous=await readPreviousNativeSnapshot();if(previous)throw new Error("현재 저장본이 없어 자동 초기화를 중단했습니다. 직전 정상 저장본을 먼저 백업해 주세요.");const preserved=await listPreservedNativeRecoveryKeys();if(preserved.length)throw new Error("현재 저장본이 없지만 보존된 복구 원본이 있습니다. 자동 초기화를 중단했습니다. 원본을 먼저 확인해 주세요.");const old=readCabinet();if(old.blocked)throw new Error("기존 저장소를 읽지 못했습니다. 원본 백업이 필요합니다.");const migrated:StoredCabinet={version:1,bottles:old.bottles};if(!validateSnapshot(migrated))throw new Error("기존 데이터 검증 실패");try{await writeNativeSnapshot(migrated,undefined);data=migrated;}catch(e){data=await readNativeSnapshot();if(!data)throw e;}}
    if(active){current.current=data;ready.current=true;setSnapshot({bottles:data.bottles,error:"",blocked:false,raw:null});}
  }catch(e){if(active){setSnapshot(s=>({...s,blocked:true,error:e instanceof Error?e.message:"앱 저장소를 열지 못했습니다."}));try{const previous=await readPreviousNativeSnapshot();if(active&&previous)setRecoveryBottles(previous.bottles);}catch{/* Keep corrupt current untouched even if previous cannot be read. */}}}finally{if(active)setLoading(false);}})();return()=>{active=false;};},[native]);
  async function commit(next: Bottle[], recover = false): Promise<boolean> {
    if(locked.current||loading)return false;
    // Never write while recovery is blocked unless the user explicitly confirmed replacement.
    if(snapshot.blocked && !recover)return false;
    if(native){if(!ready.current && !(recover&&snapshot.blocked))return false;locked.current=true;setSaving(true);try{const data:StoredCabinet={version:1,bottles:next};if(!ready.current)await restoreBlockedNativeSnapshot(data);else await writeNativeSnapshot(data,current.current);current.current=data;ready.current=true;setRecoveryBottles(undefined);setSnapshot({bottles:next,error:"",blocked:false,raw:null});return true;}catch(e){setSnapshot(s=>({...s,error:e instanceof Error?e.message:"저장 실패. 기존 기록은 유지됩니다."}));return false;}finally{locked.current=false;setSaving(false);}}

    if (snapshot.blocked && !recover) return false;
    try {
      // Refuse stale writes from another tab instead of silently overwriting them.
      if (snapshot.raw === undefined || localStorage.getItem(STORAGE_KEY) !== snapshot.raw) {
        setSnapshot(current => ({ ...current, error: "다른 탭에서 술장이 변경됐거나 저장소를 읽을 수 없어요. 새로고침 후 다시 시도해 주세요." }));
        return false;
      }
      if (next.length > MAX_BACKUP_BOTTLES) {
        setSnapshot(current => ({ ...current, error: "술장은 최대 1,000병까지 저장할 수 있어요." }));
        return false;
      }
      if (!next.every(isImportable) || new Set(next.map(b => b.id)).size !== next.length) {
        setSnapshot(current => ({...current, error: "저장할 정보가 올바르지 않아요. 입력값을 확인해 주세요."})); return false;
      }
      const raw = JSON.stringify({ version: 1, bottles: next });
      // Before replacing unreadable data, retain its exact bytes in a recovery slot.
      if (snapshot.blocked && snapshot.raw !== null) preserveLegacyRecovery(localStorage, RECOVERY_KEY, snapshot.raw);
      localStorage.setItem(STORAGE_KEY, raw);
      setSnapshot({ bottles: next, error: "", blocked: false, raw });
      return true;
    } catch {
      setSnapshot(current => ({ ...current, error: "저장 공간이 부족하거나 브라우저 저장이 차단되어 변경하지 못했어요. 기존 데이터는 유지됩니다." }));
      return false;
    }
  }
  async function migratePhotos(): Promise<number> {
    if (!native || loading || locked.current || snapshot.blocked || !ready.current || !current.current)
      throw new Error("저장소 상태가 변경되었습니다. 앱을 다시 실행한 뒤 시도해 주세요.");
    locked.current = true; setSaving(true);
    try {
      const count = await migrateNativeSnapshotPhotos(current.current);
      setSnapshot(s => ({ ...s, error: "" }));
      return count;
    } finally { locked.current = false; setSaving(false); }
  }
  return {
    loading,saving,recoveryBottles,migratePhotos,
    bottles: snapshot.bottles,
    storageError: snapshot.error,
    storageBlocked: snapshot.blocked,
    originalData: snapshot.blocked ? snapshot.raw : undefined,
    addBottle: (bottle: Bottle) => snapshot.bottles.some(b => b.id === bottle.id) ? Promise.resolve(false) : commit([...snapshot.bottles, bottle]),
    deleteBottle: async (id: string) => snapshot.bottles.some(b => b.id === id) && await commit(snapshot.bottles.filter(b => b.id !== id)),
    updateBottle: (bottle: Bottle) => snapshot.bottles.some(b => b.id === bottle.id) ? commit(snapshot.bottles.map(b => b.id === bottle.id ? bottle : b)) : Promise.resolve(false),
    removePackagedTestRecords: async (expected: Bottle[]): Promise<boolean> => {
      // Never use the recovery/replace pathway for test cleanup. Reject a stale
      // preview, even if the new cabinet happens to have the same record count.
      if (snapshot.blocked || snapshot.bottles !== expected ||
          (native && current.current?.bottles !== expected)) return false;
      const next = expected.filter(b => !isPackagedTestRecord(b));
      return next.length < expected.length && await commit(next);
    },
    restoreBottles: async (incoming: Bottle[], mode: "merge" | "replace") => {
      if (snapshot.blocked && mode !== "replace") return false;
      return commit(mode === "merge" ? mergeBottles(snapshot.bottles, incoming) : incoming, mode === "replace");
    }
  };
}
