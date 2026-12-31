const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  await page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2",1);r.onupgradeneeded=()=>r.result.createObjectStore("snapshots");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
   await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");const store=tx.objectStore("snapshots");store.delete("current");store.delete("previous");store.put({unreadable:true},"unreadable-00000000-0000-4000-8000-000000000003");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
   db.close();
  });
  await page.addInitScript(()=>{window.Capacitor={getPlatform:()=>"android"};});
  await page.reload();
  await page.getByText("보존된 복구 원본이 있습니다",{exact:false}).waitFor({timeout:10000});
  const result=await page.evaluate(async()=>{
   const s=await import("/src/lib/nativeStore.ts");
   return {currentMissing:(await s.readNativeSnapshot())===undefined,archived:(await s.readPreservedNativeRecoveryRecord("unreadable-00000000-0000-4000-8000-000000000003")).unreadable===true};
  });
  assert.deepEqual(result,{currentMissing:true,archived:true});
  console.log("archived recovery protects missing-current initialization PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
