const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
    const s=await import("/src/lib/nativeStore.ts"),p=await import("/src/lib/nativePhotoStore.ts");
    const {bottles}=await import("/src/data/mockBottles.ts");
    const image=color=>{const c=document.createElement("canvas");c.width=30;c.height=40;const x=c.getContext("2d");x.fillStyle=color;x.fillRect(0,0,30,40);return c.toDataURL("image/png");};
    const [a,b,c,d]=["#cc4822","#2244aa","#559933","#af3091"].map(image);
    const snap=url=>({version:1,bottles:[{...bottles[0],bottleImageUrl:url}]});
    await s.writeNativeSnapshot(snap(a),undefined);
    await s.writeNativeSnapshot(snap(b),snap(a));
    await s.writeNativeSnapshot(snap(c),snap(b));
    const random=await p.saveNativePhoto(new Blob([new Uint8Array([1,2,3])],{type:"image/png"}));
    const plan=await s.previewNativePhotoCleanup();
    const aRef=(await p.ensureReferencedNativePhotos([a])).get(a);
    if(plan.candidates.length!==1||plan.candidates[0].id!==aRef.photoId)throw Error("Wrong candidates");
    // Change candidate set after preview; fail closed.
    const dRef=(await p.ensureReferencedNativePhotos([d])).get(d);
    let stale=false;try{await s.applyNativePhotoCleanup(plan);}catch{stale=true;}
    const newer=await s.previewNativePhotoCleanup();
    let busy=false;
    await navigator.locks.request("cabinet-photo-snapshot-v1",{mode:"shared"},async()=>{
      try{await s.applyNativePhotoCleanup(newer);}catch{busy=true;}
    });
    const preservedBefore=(await p.readNativePhoto(aRef.photoId)).size>0;
    const cleanup=await s.applyNativePhotoCleanup(newer);
    let removed=0;for(const id of [aRef.photoId,dRef.photoId])try{await p.readNativePhoto(id);}catch{removed++;}
    const current=(await s.readNativeSnapshot()).bottles[0].bottleImageUrl===c;
    const previous=(await s.readPreviousNativeSnapshot()).bottles[0].bottleImageUrl===b;
    const randomProtected=(await p.readNativePhoto(random)).size===3;
    const e=image("#141414");await p.ensureReferencedNativePhotos([e]);
    const archivePlan=await s.previewNativePhotoCleanup();
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const key="unreadable-"+crypto.randomUUID();
    await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put({broken:true},key);tx.oncomplete=resolve;tx.onerror=reject;});db.close();
    let archiveBlocked=false;try{await s.applyNativePhotoCleanup(archivePlan);}catch{archiveBlocked=true;}
    return {stale,busy,preservedBefore,removed,cleanup:cleanup.count,current,previous,randomProtected,archiveBlocked};
  });
  assert.deepEqual(result,{stale:true,busy:true,preservedBefore:true,removed:2,cleanup:2,current:true,previous:true,randomProtected:true,archiveBlocked:true});
  console.log("Photo cleanup protects snapshots, random/recovery records, concurrent writes and stale review PASS");
  const ui=await browser.newPage({viewport:{width:360,height:800}});
  await ui.addInitScript(()=>{window.Capacitor={getPlatform:()=>"android"};});
  await ui.goto("http://127.0.0.1:5173");
  await ui.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
  await ui.evaluate(async()=>{
    const s=await import("/src/lib/nativeStore.ts"),p=await import("/src/lib/nativePhotoStore.ts");
    const {bottles}=await import("/src/data/mockBottles.ts");
    const image=color=>{const c=document.createElement("canvas");c.width=16;c.height=20;const x=c.getContext("2d");x.fillStyle=color;x.fillRect(0,0,16,20);return c.toDataURL("image/png");};
    await s.writeNativeSnapshot({version:1,bottles:[{...bottles[0],bottleImageUrl:image("#336699")}]},{version:1,bottles:[]});
    await p.ensureReferencedNativePhotos([image("#eab123")]);
  });
  await ui.reload();await ui.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
  await ui.getByRole("button",{name:"백업·복원",exact:true}).click();
  await ui.getByRole("button",{name:"저장 상태 확인",exact:true}).click();
  await ui.getByRole("button",{name:"정리 가능한 사진 확인",exact:true}).click();
  await ui.getByText("정리 후보 1장",{exact:false}).waitFor();
  assert(await ui.getByRole("button",{name:"확인한 사진만 정리",exact:true}).isDisabled());
  await ui.getByRole("checkbox",{name:"외부 백업을 보관했고 미참조 사진 정리에 동의합니다"}).check();
  await ui.getByRole("button",{name:"확인한 사진만 정리",exact:true}).click();
  await ui.getByText("1장의 미참조 사진을 정리했어요.",{exact:false}).waitFor();
  const after=await ui.evaluate(async()=>{
    const s=await import("/src/lib/nativeStore.ts"),p=await import("/src/lib/nativePhotoStore.ts");
    const plan=await s.previewNativePhotoCleanup();
    return {current:(await s.readNativeSnapshot()).bottles.length,candidates:plan.candidates.length,photos:(await p.inspectNativePhotoStorage()).photoCount};
  });
  assert.deepEqual(after,{current:1,candidates:0,photos:1});
  await ui.close();
  console.log("Native-like confirmed cleanup UI retains live photo and rejects unconfirmed removal PASS");

 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
