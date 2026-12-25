const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const s=await import("/src/lib/nativeStore.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const previous={version:1,bottles:[bottles[0]]};
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open("cabinet-native-v2",1);req.onupgradeneeded=()=>req.result.createObjectStore("snapshots");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");const store=tx.objectStore("snapshots");store.delete("current");store.put(previous,"previous");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
   db.close();
   let rejected=false;
   try{await s.writeNativeSnapshot({version:1,bottles:[]},undefined);}catch{rejected=true;}
   const currentMissing=(await s.readNativeSnapshot())===undefined;
   const previousIntact=JSON.stringify(await s.readPreviousNativeSnapshot())===JSON.stringify(previous);
   await s.restoreBlockedNativeSnapshot(previous);
   const restored=JSON.stringify(await s.readNativeSnapshot())===JSON.stringify(previous);
   return {rejected,currentMissing,previousIntact,restored};
  });
  assert.deepEqual(result,{rejected:true,currentMissing:true,previousIntact:true,restored:true});
  console.log("missing-current guarded initialization PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
