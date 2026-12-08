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
   const base={version:1,bottles:[bottles[0]]};
   const dbName="cabinet-native-v2";
   await store.writeNativeSnapshot(base,undefined);
   const huge={version:1,bottles:[{...bottles[0],id:"huge",bottleImageUrl:"data:image/jpeg;base64,"+"A".repeat(350000),note:"x".repeat(2000)}]};
   huge.bottles=Array.from({length:35},(_,i)=>({...huge.bottles[0],id:"huge-"+i}));
   let rejected=false;
   try{await store.writeNativeSnapshot(huge,base);}catch(e){rejected=/JSON 백업/.test(String(e));}
   const unchanged=JSON.stringify(await store.readNativeSnapshot())===JSON.stringify(base);
   // Existing oversized snapshots remain readable: no implicit deletion or migration.
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put(huge,"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
   db.close();
   const legacyReadable=(await store.readNativeSnapshot())?.bottles.length===35;
   // Explicit recovery must also refuse oversized snapshots, preserving the damaged original.
   const damaged={version:1,bottles:[{id:"unreadable-original"}]};
   const recoveryDb=await new Promise((resolve,reject)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   await new Promise((resolve,reject)=>{const tx=recoveryDb.transaction("snapshots","readwrite");tx.objectStore("snapshots").put(damaged,"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
   recoveryDb.close();
   let recoveryRejected=false;
   try{await store.restoreBlockedNativeSnapshot(huge);}catch(e){recoveryRejected=/JSON 백업/.test(String(e));}
   const checkDb=await new Promise((resolve,reject)=>{const r=indexedDB.open(dbName);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   const preserved=await new Promise((resolve,reject)=>{const tx=checkDb.transaction("snapshots","readonly");const q=tx.objectStore("snapshots").get("current");q.onsuccess=()=>resolve(JSON.stringify(q.result)===JSON.stringify(damaged));q.onerror=()=>reject(q.error);});
   checkDb.close();
   return {rejected,unchanged,legacyReadable,recoveryRejected,preserved};
  });
  assert.deepEqual(result,{rejected:true,unchanged:true,legacyReadable:true,recoveryRejected:true,preserved:true});
  console.log("native backup-compatible writes PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
