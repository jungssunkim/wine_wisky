const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const s=await import("/src/lib/nativeStore.ts");
   const db=await new Promise((resolve,reject)=>{const req=indexedDB.open("cabinet-native-v2",1);req.onupgradeneeded=()=>req.result.createObjectStore("snapshots");req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
   const key="unreadable-00000000-0000-4000-8000-000000000001";
   await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put({corrupt:true},key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
   db.close();
   let blocked=false;
   try{await s.writeNativeSnapshot({version:1,bottles:[]},undefined);}catch{blocked=true;}
   const currentMissing=(await s.readNativeSnapshot())===undefined;
   const archivedIntact=JSON.stringify(await s.readPreservedNativeRecoveryRecord(key))===JSON.stringify({corrupt:true});
   return {blocked,currentMissing,archivedIntact};
  });
  assert.deepEqual(result,{blocked:true,currentMissing:true,archivedIntact:true});
  console.log("archived recovery atomic initialization guard PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
