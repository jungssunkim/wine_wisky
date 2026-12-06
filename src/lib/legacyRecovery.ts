/** Keep the first damaged legacy snapshot intact. A later recovery attempt must
 * never silently replace the only byte-for-byte copy of earlier damaged data. */
export function preserveLegacyRecovery(storage: Pick<Storage,"getItem"|"setItem">, key:string, raw:string):void {
 const existing=storage.getItem(key);
 if(existing!==null && existing!==raw) throw new Error("기존 복구 원본이 이미 있습니다. 원본을 내보내기 전에는 덮어쓸 수 없습니다.");
 if(existing===null) storage.setItem(key,raw);
}
