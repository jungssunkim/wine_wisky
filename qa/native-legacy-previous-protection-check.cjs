const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const store=await import("/src/lib/nativeStore.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const first={version:1,bottles:[bottles[0]]};
   const second={version:1,bottles:[{...bottles[0],id:"second"}]};
   await store.writeNativeSnapshot(first,undefined);
   await store.writeNativeSnapshot(second,first);
   const oversized={version:1,bottles:Array.from({length:35},(_,i)=>({...bottles[0],id:"legacy-"+i,bottleImageUrl:"data:image/jpeg;base64,"+"A".repeat(350000)}))};
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put(oversized,"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
   const oversizedHealth=await store.inspectNativeStorageHealth();
   let rejected=false;
   try{await store.writeNativeSnapshot(first,oversized);}catch(e){rejected=String(e).includes("이전 정상 백업을 보호");}
   const currentUnchanged=JSON.stringify(await store.readNativeSnapshot())===JSON.stringify(oversized);
   const previousUnchanged=JSON.stringify(await store.readPreviousNativeSnapshot())===JSON.stringify(first);
   const db2=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   await new Promise((resolve,reject)=>{const tx=db2.transaction("snapshots","readwrite");const st=tx.objectStore("snapshots");st.put(second,"current");st.put(oversized,"previous");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db2.close();
   const previousOversizedHealth=await store.inspectNativeStorageHealth();
   let previousRejected=false;
   try{await store.writeNativeSnapshot(first,second);}catch(e){previousRejected=String(e).includes("이전 저장본이 손상");}
   return {oversizedHealth,previousOversizedHealth,rejected,currentUnchanged,previousUnchanged,previousRejected,previousOversizedPreserved:JSON.stringify(await store.readPreviousNativeSnapshot())===JSON.stringify(oversized),validCurrentPreserved:JSON.stringify(await store.readNativeSnapshot())===JSON.stringify(second)};
  });
  assert.deepEqual(result,{oversizedHealth:{current:"valid",previous:"valid",currentBackupReady:false,previousBackupReady:true,preservedCount:0},previousOversizedHealth:{current:"valid",previous:"valid",currentBackupReady:true,previousBackupReady:false,preservedCount:0},rejected:true,currentUnchanged:true,previousUnchanged:true,previousRejected:true,previousOversizedPreserved:true,validCurrentPreserved:true});
  console.log("oversized legacy current preserves previous recovery snapshot PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
