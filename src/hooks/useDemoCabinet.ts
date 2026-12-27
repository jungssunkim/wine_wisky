import { useRef, useState } from "react";
import { createDemoBottles } from "../data/demoBottles";
import { inspectBackup, mergeBottles } from "../lib/cabinetData";
import type { Bottle } from "../types";
import type { useCabinet } from "./useCabinet";

/** All trial writes are isolated in memory. Never access the real storage. */
export function useDemoCabinet(): ReturnType<typeof useCabinet> & { reset: () => void } {
  const [bottles, setBottles] = useState(createDemoBottles);
  const latest = useRef(bottles);
  const [storageError, setError] = useState("");
  function commit(next:Bottle[]): Promise<boolean> {
    if (!inspectBackup(next).ready) { setError("예시 술장 저장 한도 또는 입력값을 확인해 주세요."); return Promise.resolve(false); }
    latest.current = next; setBottles(next); setError(""); return Promise.resolve(true);
  }
  return {
    bottles, storageError, loading:false, saving:false, storageBlocked:false, recoveryBottles:undefined, originalData:undefined,
    addBottle: b => latest.current.some(v=>v.id===b.id) ? Promise.resolve(false) : commit([...latest.current,b]),
    updateBottle: b => latest.current.some(v=>v.id===b.id) ? commit(latest.current.map(v=>v.id===b.id?b:v)) : Promise.resolve(false),
    deleteBottle: id => latest.current.some(v=>v.id===id) ? commit(latest.current.filter(v=>v.id!==id)) : Promise.resolve(false),
    removePackagedTestRecords: async () => false,
    restoreBottles: (incoming,mode) => commit(mode==="merge"?mergeBottles(latest.current,incoming):incoming),
    migratePhotos: async () => { throw new Error("사진 저장공간 정리는 실제 술장에서만 실행할 수 있어요."); },
    reset: () => { const next=createDemoBottles(); latest.current=next; setBottles(next); setError(""); }
  };
}
