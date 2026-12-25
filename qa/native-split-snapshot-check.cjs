const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const s = await import("/src/lib/nativeStore.ts");
      const p = await import("/src/lib/nativePhotoStore.ts");
      const codec = await import("/src/lib/nativeSnapshotCodec.ts");
      const { serializeBackup, parseBackup } = await import("/src/lib/cabinetData.ts");
      const { bottles } = await import("/src/data/mockBottles.ts");
      async function access(dbName, storeName, run, mode = "readonly") {
        const db = await new Promise((resolve,reject) => {
          const request=indexedDB.open(dbName,1);
          request.onupgradeneeded=()=>request.result.createObjectStore(storeName);
          request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
        });
        try {
          return await new Promise((resolve,reject) => {
            const tx=db.transaction(storeName,mode), req=run(tx.objectStore(storeName));
            tx.oncomplete=()=>resolve(req?.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
          });
        } finally { db.close(); }
      }
      const read = key => access("cabinet-native-v2","snapshots",store=>store.get(key));
      const write = (key,value) => access("cabinet-native-v2","snapshots",store=>store.put(value,key),"readwrite");
      const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b);
      const image = color => {
        const c=document.createElement("canvas");c.width=32;c.height=48;
        const ctx=c.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,c.width,c.height);
        return c.toDataURL("image/png");
      };
      const front=image("#aa3412"),rear=image("#319293"),replacement=image("#120011");
      const legacy={version:1,bottles:[{...bottles[0],bottleImageUrl:front,originalBottleImageUrl:rear},
        {...bottles[1],bottleImageUrl:front}]};
      const previous={version:1,bottles:[bottles[2]]};
      await write("current",legacy); await write("previous",previous);
      const originalState=await s.inspectNativePhotoLayout();
      // The user can still open a legacy snapshot and export normally before conversion.
      const before=equal(await s.readNativeSnapshot(),legacy);
      const oldQuota=navigator.storage.estimate;
      let quotaBlocked=false;
      Object.defineProperty(navigator.storage,"estimate",{configurable:true,value:async()=>({usage:100,quota:100})});
      try { await s.migrateNativeSnapshotPhotos(legacy); } catch { quotaBlocked=true; }
      finally { Object.defineProperty(navigator.storage,"estimate",{configurable:true,value:oldQuota}); }
      const quotaPreserved=equal(await read("current"),legacy)&&equal(await read("previous"),previous)&&(await p.inspectNativePhotoStorage()).photoCount===0;
      const migrated=await s.migrateNativeSnapshotPhotos(legacy);
      const raw=await read("current"), layout=await s.inspectNativePhotoLayout();
      const split=raw.version===2&&codec.validateSplitSnapshot(raw)&&!JSON.stringify(raw).includes("data:image/");
      const duplicateLink=raw.photos[0].photoId===raw.photos[2].photoId&&raw.photos[0].digest===raw.photos[2].digest;
      const hydrated=await s.readNativeSnapshot();
      const preserved=hydrated.bottles[0].bottleImageUrl===front&&hydrated.bottles[0].originalBottleImageUrl===rear&&hydrated.bottles[1].bottleImageUrl===front;
      const oldIntact=equal(await read("previous"),previous);
      // Even an apparently valid subset of links must never quietly hide a photo.
      await write("current",{...raw,photos:raw.photos.slice(0,-1),photoCount:raw.photoCount-1});
      let manifestBlocked=false;
      try { await s.readNativeSnapshot(); } catch { manifestBlocked=true; }
      await write("current",raw);
      const originals=await s.listNativeMigrationOriginals();
      const archived=originals.length===1&&equal(await s.readNativeMigrationOriginal(originals[0].key),legacy);
      const backup=parseBackup(serializeBackup(hydrated.bottles));
      const portable=backup[0].bottleImageUrl===front&&backup[0].originalBottleImageUrl===rear;
      const initialPhotoCount=(await p.inspectNativePhotoStorage()).photoCount;
      const idempotent=(await s.migrateNativeSnapshotPhotos(hydrated))===0&&(await s.listNativeMigrationOriginals()).length===1;
      const edited={version:1,bottles:hydrated.bottles.map((b,i)=>i?b:{...b,note:"memo after migration"})};
      await s.writeNativeSnapshot(edited,hydrated);
      const reuse=(await p.inspectNativePhotoStorage()).photoCount===initialPhotoCount&&
        (await read("current")).photos[0].photoId===raw.photos[0].photoId;
      const previousPhoto=await s.readPreviousNativeSnapshot();
      const previousPortable=previousPhoto.bottles[0].bottleImageUrl===front&&previousPhoto.bottles[0].originalBottleImageUrl===rear;
      let staleBlocked=false;
      try { await s.writeNativeSnapshot(legacy,hydrated); } catch { staleBlocked=true; }
      const editPreserved=(await s.readNativeSnapshot()).bottles[0].note==="memo after migration";
      // Add a new photo, then delete its independently stored data to simulate loss.
      const changed={version:1,bottles:edited.bottles.map((b,i)=>i?b:{...b,bottleImageUrl:replacement})};
      await s.writeNativeSnapshot(changed,edited);
      const changedRaw=await read("current");
      const changedId=changedRaw.photos.find(ref=>ref.bottleId===changed.bottles[0].id&&ref.field==="bottleImageUrl").photoId;
      const blobCountAfterReplace=(await p.inspectNativePhotoStorage()).photoCount;
      await access("cabinet-photo-v1","photos",store=>store.delete(changedId),"readwrite");
      let missingBlocked=false,writeBlocked=false;
      try { await s.readNativeSnapshot(); } catch { missingBlocked=true; }
      try { await s.writeNativeSnapshot(legacy,changed); } catch { writeBlocked=true; }
      const health=await s.inspectNativeStorageHealth();
      await s.restoreBlockedNativeSnapshot(previousPhoto);
      const protectedRaw=(await s.listPreservedNativeRecoveryKeys()).length===1&&
        equal(await s.readPreservedNativeRecoveryRecord((await s.listPreservedNativeRecoveryKeys())[0]),changedRaw);
      const recovered=(await s.readNativeSnapshot()).bottles[0].bottleImageUrl===front;
      // Corrupt an existing blob with a different byte stream of the same size/type.
      const restoredRaw=await read("current");
      const photoId=restoredRaw.photos[0].photoId;
      const blob=await p.readNativePhoto(photoId);
      const bytes=new Uint8Array(await blob.arrayBuffer());bytes[0]^=1;
      await access("cabinet-photo-v1","photos",store=>store.put(new Blob([bytes],{type:blob.type}),photoId),"readwrite");
      let digestBlocked=false, stagingBlocked=false;
      try { await s.readNativeSnapshot(); } catch { digestBlocked=true; }
      try { await p.ensureReferencedNativePhotos([front]); } catch { stagingBlocked=true; }
      const tampered=await p.readNativePhoto(photoId);
      const tamperedPreserved=new Uint8Array(await tampered.arrayBuffer())[0]===bytes[0];
      const backupOriginal=await s.readNativeMigrationOriginal(originals[0].key);
      const originalRecoveryIndependent=backupOriginal.bottles[0].bottleImageUrl===front;
      // Explicit recovery creates a verified alternate without losing the damaged primary.
      await s.restoreBlockedNativeSnapshot(backupOriginal);
      const repairedRaw=await read("current"),repaired=await s.readNativeSnapshot();
      const alternateRecovered=repaired.bottles[0].bottleImageUrl===front&&repairedRaw.photos[0].photoId!==photoId;
      const damagedPrimaryRemains=new Uint8Array(await (await p.readNativePhoto(photoId)).arrayBuffer())[0]===bytes[0];
      const repairedPrevious=await s.readPreviousNativeSnapshot();
      const previousRepaired=repairedPrevious.bottles[0].bottleImageUrl===front;
      const afterRecovery={version:1,bottles:repaired.bottles.map((b,i)=>i?b:{...b,note:"normal edit after recovery"})};
      await s.writeNativeSnapshot(afterRecovery,repaired);
      const laterEdit=(await s.readNativeSnapshot()).bottles[0].note==="normal edit after recovery";
      const laterRef=(await read("current")).photos[0].photoId===repairedRaw.photos[0].photoId;
      return {before,originalState,quotaBlocked,quotaPreserved,migrated,split,duplicateLink,preserved,oldIntact,manifestBlocked,archived,portable,layout,initialPhotoCount,idempotent,reuse,previousPortable,staleBlocked,editPreserved,blobCountAfterReplace,missingBlocked,writeBlocked,health,protectedRaw,recovered,digestBlocked,stagingBlocked,tamperedPreserved,originalRecoveryIndependent,alternateRecovered,damagedPrimaryRemains,previousRepaired,laterEdit,laterRef};
    });
    assert.deepEqual(result,{
      before:true,originalState:{inlinePhotos:3,linkedPhotos:0,originalCount:0},quotaBlocked:true,quotaPreserved:true,
      migrated:3,split:true,duplicateLink:true,preserved:true,oldIntact:true,manifestBlocked:true,archived:true,portable:true,
      layout:{inlinePhotos:0,linkedPhotos:3,originalCount:1},initialPhotoCount:2,idempotent:true,reuse:true,previousPortable:true,
      staleBlocked:true,editPreserved:true,blobCountAfterReplace:3,missingBlocked:true,writeBlocked:true,
      health:{current:"damaged",previous:"valid",currentBackupReady:false,previousBackupReady:true,preservedCount:0},
      protectedRaw:true,recovered:true,digestBlocked:true,stagingBlocked:true,tamperedPreserved:true,originalRecoveryIndependent:true,alternateRecovered:true,damagedPrimaryRemains:true,previousRepaired:true,laterEdit:true,laterRef:true
    });
    console.log("Photo split snapshots: legacy migration, deduplication, JSON roundtrip, backup recovery, missing/corrupt blob protection PASS");
    await page.close();

    const racePage=await browser.newPage();
    await racePage.goto("http://127.0.0.1:5173");
    const race=await racePage.evaluate(async()=>{
      const s=await import("/src/lib/nativeStore.ts");
      const {bottles}=await import("/src/data/mockBottles.ts");
      const old={version:1,bottles:[{...bottles[0],bottleImageUrl:"data:image/png;base64,AQID"}]};
      const winner={version:1,bottles:[{...bottles[1],note:"concurrent winner"}]};
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2",1);r.onupgradeneeded=()=>r.result.createObjectStore("snapshots");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put(old,"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      db.close();
      const digest=crypto.subtle.digest.bind(crypto.subtle);
      let release, started;
      const pause=new Promise(resolve=>{release=resolve;});
      const entered=new Promise(resolve=>{started=resolve;});
      let first=true;
      Object.defineProperty(crypto.subtle,"digest",{configurable:true,value:async(...args)=>{
        if(first){first=false;started();await pause;}
        return digest(...args);
      }});
      try {
        const migrating=s.migrateNativeSnapshotPhotos(old).then(()=>false,()=>true);
        await entered;
        await s.writeNativeSnapshot(winner,old);
        release();
        const refused=await migrating;
        return {refused,winner:JSON.stringify(await s.readNativeSnapshot())===JSON.stringify(winner),previous:JSON.stringify(await s.readPreviousNativeSnapshot())===JSON.stringify(old),archives:(await s.listNativeMigrationOriginals()).length};
      } finally { release(); delete crypto.subtle.digest; }
    });
    assert.deepEqual(race,{refused:true,winner:true,previous:true,archives:0});
    console.log("Photo migration racing a normal write leaves the winning snapshot and its previous record unchanged PASS");
    await racePage.close();

    const ui=await browser.newPage({viewport:{width:390,height:844}});
    await ui.goto("http://127.0.0.1:5173");
    await ui.evaluate(async()=>{
      const {bottles}=await import("/src/data/mockBottles.ts");
      const c=document.createElement("canvas");c.width=20;c.height=30;c.getContext("2d").fillRect(0,0,20,30);
      const legacy={version:1,bottles:[{...bottles[0],bottleImageUrl:c.toDataURL("image/png")}]};
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2",1);r.onupgradeneeded=()=>r.result.createObjectStore("snapshots");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put(legacy,"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();
    });
    await ui.addInitScript(()=>{
      window.__writes=[];
      window.Capacitor={getPlatform:()=>"android",Plugins:{
        Filesystem:{writeFile:async args=>{window.__writes.push(args);return {uri:"file:///cache/backup.json"};}},
        Share:{share:async()=>{}}
      }};
    });
    await ui.reload();
    await ui.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
    await ui.getByRole("button",{name:"백업·복원",exact:true}).click();
    await ui.getByRole("button",{name:"저장 상태 확인",exact:true}).click();
    await ui.getByRole("button",{name:"사진 분리 저장 적용",exact:true}).waitFor();
    assert(await ui.getByRole("button",{name:"사진 분리 저장 적용",exact:true}).isDisabled());
    await ui.getByRole("button",{name:"백업 파일 저장",exact:true}).click();
    await ui.getByText("공유 메뉴에서 백업 파일을 외부에 보관해 주세요.",{exact:true}).waitFor();
    await ui.getByRole("checkbox",{name:"외부 백업을 보관했고 사진 분리 이전에 동의합니다"}).check();
    await ui.getByRole("button",{name:"사진 분리 저장 적용",exact:true}).click();
    await ui.getByText("1장의 사진을 분리 저장했어요. 이전 원본도 보존했습니다.",{exact:true}).waitFor();
    await ui.getByRole("button",{name:"이전 전 원본 1 백업",exact:true}).click();
    await ui.getByText("사진 이전 전 원본을 공유 메뉴에서 외부에 보관해 주세요.",{exact:true}).waitFor();
    const exported=await ui.evaluate(()=>window.__writes.map(w=>JSON.parse(w.data)));
    assert.equal(exported.length,2);assert.deepEqual(exported[0].bottles,exported[1].bottles);
    await ui.reload();
    await ui.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
    await ui.locator("img.bottle-photo").waitFor();
    console.log("Native-like UI: explicit backup confirmation, migration, archive export, and photo on reload PASS");
    await ui.close();
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
