import type { Bottle } from "../types";
import { isImportable, MAX_BACKUP_BOTTLES, serializeBackup } from "./cabinetData";
export type StoredCabinet={version:1;bottles:Bottle[]};
const NAME="cabinet-native-v2", STORE="snapshots";
function openDB():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{const req=indexedDB.open(NAME,1);req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE);};req.onerror=()=>reject(req.error);req.onblocked=()=>reject(new Error("저장소 사용 중"));req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>db.close();resolve(db);};});}
export function validateSnapshot(value:unknown):value is StoredCabinet{if(!value||typeof value!=="object")return false;const s=value as StoredCabinet;return s.version===1&&Array.isArray(s.bottles)&&s.bottles.length<=MAX_BACKUP_BOTTLES&&Array.from(s.bottles).every(isImportable)&&new Set(s.bottles.map(b=>b.id)).size===s.bottles.length;}
export async function readNativeSnapshot():Promise<StoredCabinet|undefined>{const db=await openDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(STORE,"readonly");const req=tx.objectStore(STORE).get("current");tx.oncomplete=()=>{if(req.result===undefined)resolve(undefined);else if(validateSnapshot(req.result))resolve(req.result);else reject(new Error("저장된 데이터가 올바르지 않습니다."));};tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
export async function writeNativeSnapshot(next:StoredCabinet,expected:StoredCabinet|undefined):Promise<void>{if(!validateSnapshot(next))throw new Error("저장할 데이터가 올바르지 않습니다.");try{serializeBackup(next.bottles);}catch{throw new Error("JSON 백업으로 내보낼 수 없는 데이터입니다. 저장하지 않았으며 기존 기록은 유지됩니다.");}const db=await openDB();try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction(STORE,"readwrite");const store=tx.objectStore(STORE);const req=store.get("current");let conflict=false,damagedCurrent=false,damagedPrevious=false,unexportableCurrent=false;req.onsuccess=()=>{if(req.result!==undefined&&!validateSnapshot(req.result)){damagedCurrent=true;tx.abort();return;}if(JSON.stringify(req.result)!==JSON.stringify(expected)){conflict=true;tx.abort();return;}if(req.result!==undefined){const previous=store.get("previous");previous.onsuccess=()=>{if(previous.result!==undefined&&!validateSnapshot(previous.result)){damagedPrevious=true;tx.abort();return;}if(previous.result!==undefined){try{serializeBackup(previous.result.bottles);}catch{damagedPrevious=true;tx.abort();return;}}try{serializeBackup(req.result.bottles);}catch{unexportableCurrent=true;tx.abort();return;}store.put(req.result,"previous");store.put(next,"current");};}else{const previous=store.get("previous");previous.onsuccess=()=>{if(previous.result!==undefined){conflict=true;tx.abort();return;}const keys=store.getAllKeys();keys.onsuccess=()=>{if(keys.result.length>0){conflict=true;tx.abort();return;}store.add(next,"current");};};}};tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(damagedCurrent?new Error("현재 저장본이 손상되어 저장을 중단했습니다. 원본을 보호하고 있습니다."):damagedPrevious?new Error("이전 저장본이 손상되어 저장을 중단했습니다. 원본을 보호하고 있습니다."):unexportableCurrent?new Error("현재 저장본이 JSON 백업 제한을 초과하여 이전 정상 백업을 보호합니다. 원본을 먼저 별도 보관해 주세요."):conflict?new Error("다른 화면에서 데이터가 변경됐습니다. 앱을 다시 실행해 주세요."):tx.error??new Error("저장 실패"));});}finally{db.close();}}

/** Read-only recovery candidate. Never silently replace a corrupt current snapshot. */
export async function readPreviousNativeSnapshot():Promise<StoredCabinet|undefined>{
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly");
  const req=tx.objectStore(STORE).get("previous");
  tx.oncomplete=()=>{if(req.result===undefined)resolve(undefined);else if(validateSnapshot(req.result))resolve(req.result);else reject(new Error("이전 저장 데이터도 올바르지 않습니다."));};
  tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}

/** Explicit user-confirmed restore only. Keep the unreadable current record intact
 * in a separate slot before replacing it; never overwrite the previous snapshot. */
export async function restoreBlockedNativeSnapshot(next:StoredCabinet):Promise<void>{
 if(!validateSnapshot(next))throw new Error("복원 파일이 올바르지 않습니다.");
 try{serializeBackup(next.bottles);}catch{throw new Error("JSON 백업으로 내보낼 수 없는 복원 데이터입니다. 원본은 유지됩니다.");}
 const db=await openDB();
 try{await new Promise<void>((resolve,reject)=>{
  const tx=db.transaction(STORE,"readwrite");
  const store=tx.objectStore(STORE);
  const req=store.get("current");
  req.onsuccess=()=>{
   const old=req.result;
   // Only the damaged state may use this path; never overwrite valid data.
   if(old!==undefined && validateSnapshot(old)){tx.abort();return;}
   if(old===undefined){
    // Explicit restore is allowed only when a valid previous snapshot survives.
    // add() refuses to overwrite a concurrently created current record.
    const previous=store.get("previous");
    previous.onsuccess=()=>{
     if(!validateSnapshot(previous.result)){tx.abort();return;}
     store.add(next,"current");
    };
    return;
   }
   if(old!==undefined){
    const key="unreadable-"+crypto.randomUUID();
    // add() fails atomically on a UUID collision instead of overwriting an archived original.
    store.add(old,key);
   }
   store.put(next,"current");
  };
  tx.oncomplete=()=>resolve();
  tx.onerror=()=>reject(tx.error);
  tx.onabort=()=>reject(new Error("복원을 중단했습니다. 저장소 상태가 바뀌었거나 원본 보존에 실패했습니다."));
 });}finally{db.close();}
}


/** List protected damaged snapshots without mutating the database. */
export async function listPreservedNativeRecoveryKeys():Promise<string[]>{
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly");
  const req=tx.objectStore(STORE).getAllKeys();
  tx.oncomplete=()=>resolve(req.result.filter((key):key is string=>typeof key==="string"&&/^unreadable-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)).sort());
  tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}

/** Read an archived damaged record for a manual export; never auto-restore it. */
export async function readPreservedNativeRecoveryRecord(key:string):Promise<unknown>{
 if(!/^unreadable-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key))throw new Error("복구 원본 키가 올바르지 않습니다.");
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly");
  const req=tx.objectStore(STORE).get(key);
  tx.oncomplete=()=>req.result===undefined?reject(new Error("보관된 복구 원본을 찾을 수 없습니다.")):resolve(req.result);
  tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}

/** Read-only health summary for a recovery screen; never repairs or deletes records. */
export async function inspectNativeStorageHealth():Promise<{current:"missing"|"valid"|"damaged";previous:"missing"|"valid"|"damaged";currentBackupReady:boolean;previousBackupReady:boolean;preservedCount:number}>{
 const db=await openDB();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(STORE,"readonly");const store=tx.objectStore(STORE);
  const current=store.get("current"),previous=store.get("previous"),keys=store.getAllKeys();
  const status=(value:unknown)=>value===undefined?"missing":validateSnapshot(value)?"valid":"damaged";
  const backupReady=(value:unknown)=>{if(!validateSnapshot(value))return false;try{serializeBackup(value.bottles);return true;}catch{return false;}};
  tx.oncomplete=()=>resolve({current:status(current.result),previous:status(previous.result),currentBackupReady:backupReady(current.result),previousBackupReady:backupReady(previous.result),preservedCount:keys.result.filter(key=>typeof key==="string"&&/^unreadable-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)).length});
  tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{db.close();}
}
