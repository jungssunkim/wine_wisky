const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
// A blocked IndexedDB open may later succeed; its connection must be closed.
const photoStoreSource = fs.readFileSync("src/lib/nativePhotoStore.ts", "utf8");
// A rounded aggregate must never be accepted as a safe migration byte estimate.
assert.match(photoStoreSource, /Number\.isSafeInteger\(totalBytes \+ photo\.size\)/);
// Storage diagnostics must reject unsafe aggregate sizes without mutating records.
assert.match(photoStoreSource, /Number\.isSafeInteger\(photoCount \+ 1\)/);
assert.match(photoStoreSource, /Number\.isSafeInteger\(totalBytes \+ cursor\.value\.size\)/);
assert.ok(photoStoreSource.includes('reject(new Error("사진 저장소 용량을 안전하게 계산할 수 없습니다."))'), "Unsafe photo storage aggregate must reject");
assert.match(photoStoreSource, /throw new Error\("사진 총용량을 안전하게 계산할 수 없습니다\."\)/);
assert.match(photoStoreSource, /request\.onblocked\s*=\s*\(\)\s*=>\s*\{\s*blocked\s*=\s*true;/);
assert.match(photoStoreSource, /if\s*\(blocked\)\s*\{\s*db\.close\(\);\s*return;\s*\}/);
(async () => {
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const storageBefore = await photos.inspectNativePhotoStorage();
      const first = new Blob([new Uint8Array([1,2,3,4])], {type:"image/jpeg"});
      const second = new Blob([new Uint8Array([5,6,7])], {type:"image/png"});
      const id1 = await photos.saveNativePhoto(first);
      const id2 = await photos.saveNativePhoto(second);
      const read1 = await photos.readNativePhoto(id1);
      const read2 = await photos.readNativePhoto(id2);
      const storageAfter = await photos.inspectNativePhotoStorage();
      const storageReadOnly = storageAfter.photoCount === storageBefore.photoCount + 2 && storageAfter.totalBytes === storageBefore.totalBytes + 7;
      // A valid Blob container can still contain unsupported or empty photo data.
      // Inspection must reject it without deleting or rewriting any record.
      const injectPhoto = (blob) => new Promise((resolve, reject) => {
        const open = indexedDB.open("cabinet-photo-v1");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("photos", "readwrite");
          tx.objectStore("photos").put(blob, id2);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => { db.close(); reject(tx.error); };
        };
      });
      await injectPhoto(new Blob(["invalid"], {type:"text/plain"}));
      let invalidStoredPhotoRejected=false;
      try { await photos.inspectNativePhotoStorage(); }
      catch { invalidStoredPhotoRejected=true; }
      const corruptRecordStillPresent=(await photos.readNativePhoto(id2).then(()=>false,()=>true));
      await injectPhoto(second);
      const storageRecovered=await photos.inspectNativePhotoStorage();
      const restoredInspection=storageRecovered.photoCount===storageAfter.photoCount && storageRecovered.totalBytes===storageAfter.totalBytes;
      // An otherwise valid image stored under a non-UUID key is inaccessible
      // through the public reader. Inspection must report it, without removing it.
      const invalidKey="invalid-photo-key-test";
      const withStore=(mode, operation)=>new Promise((resolve,reject)=>{
        const open=indexedDB.open("cabinet-photo-v1");
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
          const db=open.result;
          const tx=db.transaction("photos",mode);
          const req=operation(tx.objectStore("photos"));
          tx.oncomplete=()=>{db.close();resolve(req?.result);};
          tx.onerror=()=>{db.close();reject(tx.error);};
          tx.onabort=()=>{db.close();reject(tx.error);};
        };
      });
      await withStore("readwrite",store=>store.put(first,invalidKey));
      let invalidKeyRejected=false;
      try { await photos.inspectNativePhotoStorage(); } catch { invalidKeyRejected=true; }
      const invalidKeyPreserved=(await withStore("readonly",store=>store.get(invalidKey))) instanceof Blob;
      await withStore("readwrite",store=>store.delete(invalidKey));
      const invalidKeyRecovery=JSON.stringify(await photos.inspectNativePhotoStorage())===JSON.stringify(storageRecovered);
      let rejectedType=false, rejectedSize=false, rejectedMissing=false;
      try { await photos.saveNativePhoto(new Blob(["x"], {type:"text/plain"})); } catch { rejectedType=true; }
      try { await photos.saveNativePhoto(new Blob([new Uint8Array(12*1024*1024+1)], {type:"image/jpeg"})); } catch { rejectedSize=true; }
      try { await photos.readNativePhoto("00000000-0000-4000-8000-000000000000"); } catch { rejectedMissing=true; }
      let malformedReferenceRejected=false;
      try { await photos.readNativePhoto("00000000-0000-4000-0000-000000000000"); } catch (error) { malformedReferenceRejected=String(error).includes("올바르지 않은 사진 참조"); }
      const legacy=photos.decodeLegacyPhotoDataUrl("data:image/png;base64,AQID");
      const copiedId=await photos.copyLegacyPhotoToNativeStore("data:image/png;base64,AQID");
      const copied=await photos.readNativePhoto(copiedId);
      const exportedLegacy=await photos.exportNativePhotoDataUrl(copiedId);
      const exportedJpeg=await photos.exportNativePhotoDataUrl(id1);
      let missingExportRejected=false;
      try { await photos.exportNativePhotoDataUrl("00000000-0000-4000-8000-000000000000"); } catch { missingExportRejected=true; }

      let invalidCopyRejected=false;
      try { await photos.copyLegacyPhotoToNativeStore("data:image/png;base64,%%%"); } catch { invalidCopyRejected=true; }
      let malformedRejected=false,oversizeLegacyRejected=false;
      try { photos.decodeLegacyPhotoDataUrl("data:image/png;base64,%%%"); } catch { malformedRejected=true; }
      try { photos.decodeLegacyPhotoDataUrl("data:image/png;base64,"+"AAAA".repeat(4*1024*1024+1)); } catch { oversizeLegacyRejected=true; }
      let hugeMalformedRejected=false, nonStringRejected=false;
      try { photos.decodeLegacyPhotoDataUrl("data:image/png;base64,"+"!".repeat(17*1024*1024)); } catch { hugeMalformedRejected=true; }
      try { photos.decodeLegacyPhotoDataUrl(null); } catch { nonStringRejected=true; }
      const originalBottles=[{id:"a",bottleImageUrl:"data:image/png;base64,AQID",originalBottleImageUrl:"https://example.com/untouched.png"},{id:"b",originalBottleImageUrl:"data:image/png;base64,AQIE"}];
      const migrationEstimate=photos.estimateLegacyPhotoMigration(originalBottles);
      const migrationEstimateUnchanged=JSON.stringify(originalBottles)===JSON.stringify([
        {id:"a",bottleImageUrl:"data:image/png;base64,AQID",originalBottleImageUrl:"https://example.com/untouched.png"},
        {id:"b",originalBottleImageUrl:"data:image/png;base64,AQIE"}
      ]);
      let estimateRejectedCorrupt=false,estimateRejectedDuplicate=false;
      try { photos.estimateLegacyPhotoMigration([{id:"bad",bottleImageUrl:"data:image/png;base64,%%%"}]); }
      catch { estimateRejectedCorrupt=true; }
      try { photos.estimateLegacyPhotoMigration([{id:"same"},{id:"same"}]); }
      catch { estimateRejectedDuplicate=true; }
      // Known insufficient quota must reject before writing a single staged blob.
      const storageDescriptor=Object.getOwnPropertyDescriptor(navigator,"storage");
      const countBeforeQuota=await photos.inspectNativePhotoStorage();
      let quotaRejected=false;
      try {
        Object.defineProperty(navigator,"storage",{configurable:true,value:{estimate:async()=>({usage:90,quota:100})}});
        try { await photos.stageLegacyBottlePhotos(originalBottles); }
        catch(error) { quotaRejected=String(error).includes("저장공간이 부족"); }
      } finally {
        if(storageDescriptor) Object.defineProperty(navigator,"storage",storageDescriptor);
        else delete navigator.storage;
      }
      const countAfterQuota=await photos.inspectNativePhotoStorage();
      if(!quotaRejected || JSON.stringify(countBeforeQuota)!==JSON.stringify(countAfterQuota))
        throw new Error("Insufficient quota must reject staging without changing photo records");
      // The staging preflight must not reread live photo getters after decoding.
      // A second read can produce a quota estimate for different bytes.
      let photoGetterReads=0;
      const getterBottle={id:"getter-once"};
      Object.defineProperty(getterBottle,"bottleImageUrl",{
        enumerable:true,
        get(){photoGetterReads++;return photoGetterReads===1?"data:image/png;base64,AQID":"data:image/png;base64,%%%";}
      });
      const getterStaged=await photos.stageLegacyBottlePhotos([getterBottle]);
      const getterReadOnce=photoGetterReads===1 && getterStaged.length===1 &&
        Array.from(new Uint8Array(await (await photos.readNativePhoto(getterStaged[0].photoId)).arrayBuffer())).join(",")==="1,2,3";
      const before=JSON.stringify(originalBottles);
      const staged=await photos.stageLegacyBottlePhotos(originalBottles);
      const stagedBytes=await Promise.all(staged.map(async item=>Array.from(new Uint8Array(await (await photos.readNativePhoto(item.photoId)).arrayBuffer()))));
      photos.validateStagedPhotoManifest(originalBottles,staged);
      await photos.verifyStagedPhotoManifest(originalBottles,staged);
      const backupCopy=await photos.createLegacyPhotoBackupCopy(originalBottles,staged);
      const backupRoundtrip=JSON.stringify(backupCopy)===before && backupCopy!==originalBottles && backupCopy[0]!==originalBottles[0];
      const nestedSource=[{id:"nested",bottleImageUrl:"https://example.com/keep.png",metadata:{journal:{notes:["original"]}}}];
      const nestedBackup=await photos.createLegacyPhotoBackupCopy(nestedSource,[]);
      nestedBackup[0].metadata.journal.notes.push("backup-only");
      const nestedCopyIsolated=nestedSource[0].metadata.journal.notes.length===1 && nestedBackup[0].metadata.journal.notes.length===2;
      const concurrentSource=[{id:"live-edit",bottleImageUrl:"data:image/png;base64,AQID",metadata:{notes:["before"]}}];
      const concurrentStaged=await photos.stageLegacyBottlePhotos(concurrentSource);
      const pendingBackup=photos.createLegacyPhotoBackupCopy(concurrentSource,concurrentStaged);
      // This edit happens while the async verification is pending.
      concurrentSource[0].bottleImageUrl="data:image/png;base64,AQIE";
      concurrentSource[0].metadata.notes.push("after");
      const concurrentBackup=await pendingBackup;
      const concurrentEditIsolated=concurrentBackup[0].bottleImageUrl==="data:image/png;base64,AQID" && concurrentBackup[0].metadata.notes.join(",")==="before";
      const mutableSource=[{id:"manifest-edit",bottleImageUrl:"data:image/png;base64,AQID"}];
      const mutableManifest=await photos.stageLegacyBottlePhotos(mutableSource);
      const expectedPhotoId=mutableManifest[0].photoId;
      const mutablePending=photos.createLegacyPhotoBackupCopy(mutableSource,mutableManifest);
      mutableManifest[0].photoId="00000000-0000-4000-8000-000000000000";
      const mutableBackup=await mutablePending;
      const manifestEditIsolated=mutableBackup[0].bottleImageUrl==="data:image/png;base64,AQID" &&
        mutableManifest[0].photoId!==expectedPhotoId;
      // Direct verification must use a single snapshot even if the UI edits
      // the source and manifest immediately after the async call starts.
      const verifySource=[{id:"verify-race",bottleImageUrl:"data:image/png;base64,AQID"}];
      const verifyManifest=await photos.stageLegacyBottlePhotos(verifySource);
      const verifyPending=photos.verifyStagedPhotoManifest(verifySource,verifyManifest);
      verifySource[0].bottleImageUrl="data:image/png;base64,AQIE";
      verifyManifest[0].photoId="00000000-0000-4000-8000-000000000000";
      let verificationSnapshotIsolated=false;
      try { await verifyPending; verificationSnapshotIsolated=true; } catch {}
      // Simulate an IndexedDB photo replacement after byte verification but
      // before the backup export reads the stored blob again.
      const raceSource=[{id:"race",bottleImageUrl:"data:image/png;base64,AQID"}];
      const raceManifest=await photos.stageLegacyBottlePhotos(raceSource);
      const realArrayBuffer=Blob.prototype.arrayBuffer;
      let raceReads=0, raceTriggered=false, raceRejected=false;
      Blob.prototype.arrayBuffer=async function(...args) {
        raceReads++;
        if (raceReads===2) {
          await new Promise((resolve,reject)=>{
            const req=indexedDB.open("cabinet-photo-v1");
            req.onerror=()=>reject(req.error);
            req.onsuccess=()=>{
              const db=req.result;
              const tx=db.transaction("photos","readwrite");
              tx.objectStore("photos").put(new Blob([new Uint8Array([9,8,7])],{type:"image/png"}),raceManifest[0].photoId);
              tx.oncomplete=()=>{db.close();resolve();};
              tx.onerror=()=>{db.close();reject(tx.error);};
            };
          });
          raceTriggered=true;
        }
        return realArrayBuffer.apply(this,args);
      };
      try { await photos.createLegacyPhotoBackupCopy(raceSource,raceManifest); }
      catch { raceRejected=true; }
      finally { Blob.prototype.arrayBuffer=realArrayBuffer; }
      const raceSourceIntact=raceSource[0].bottleImageUrl==="data:image/png;base64,AQID";
      const sourceStillIntact=JSON.stringify(originalBottles)===before;
      let incompleteBackupRejected=false;
      try { await photos.createLegacyPhotoBackupCopy(originalBottles,staged.slice(0,1)); } catch { incompleteBackupRejected=true; }
      const corruptId=staged[1].photoId;
      await new Promise((resolve,reject)=>{const req=indexedDB.open("cabinet-photo-v1");req.onsuccess=()=>{const db=req.result;const tx=db.transaction("photos","readwrite");tx.objectStore("photos").put(new Blob([new Uint8Array([1,2,9])],{type:"image/png"}),corruptId);tx.oncomplete=()=>{db.close();resolve()};tx.onerror=()=>{db.close();reject(tx.error)}};req.onerror=()=>reject(req.error)});
      let corruptManifestRejected=false;
      try {await photos.verifyStagedPhotoManifest(originalBottles,staged);} catch {corruptManifestRejected=true;}
      let corruptBackupRejected=false;
      try { await photos.createLegacyPhotoBackupCopy(originalBottles,staged); } catch { corruptBackupRejected=true; }
      let missingBlobRejected=false;
      try {await photos.verifyStagedPhotoManifest(originalBottles,[{...staged[0],photoId:"00000000-0000-4000-8000-000000000000"},staged[1]]);} catch {missingBlobRejected=true;}
      let missingManifestRejected=false,duplicateManifestRejected=false,staleManifestRejected=false,invalidManifestIdRejected=false;
      let aliasedPhotoRejected=false;
      try {photos.validateStagedPhotoManifest(originalBottles,[staged[0],{...staged[1],photoId:staged[0].photoId}]);} catch {aliasedPhotoRejected=true;}
      try {photos.validateStagedPhotoManifest(originalBottles,staged.slice(0,1));} catch {missingManifestRejected=true;}
      try {photos.validateStagedPhotoManifest(originalBottles,[...staged,staged[0]]);} catch {duplicateManifestRejected=true;}
      try {photos.validateStagedPhotoManifest(originalBottles,[...staged.slice(0,1),{...staged[1],bottleId:"wrong"}]);} catch {staleManifestRejected=true;}
      try {photos.validateStagedPhotoManifest(originalBottles,[{...staged[0],photoId:"invalid"},staged[1]]);} catch {invalidManifestIdRejected=true;}

      let duplicateRejected=false;
      try {await photos.stageLegacyBottlePhotos([{id:"same"},{id:"same"}]);} catch {duplicateRejected=true;}
      let numericBottleIdRejected=false, blankBottleIdRejected=false, numericManifestIdRejected=false;
      try { await photos.stageLegacyBottlePhotos([{id:123,bottleImageUrl:"data:image/png;base64,AQID"}]); } catch { numericBottleIdRejected=true; }
      try { await photos.stageLegacyBottlePhotos([{id:"   ",bottleImageUrl:"data:image/png;base64,AQID"}]); } catch { blankBottleIdRejected=true; }
      try { photos.validateStagedPhotoManifest([{id:123,bottleImageUrl:"data:image/png;base64,AQID"}],[]); } catch { numericManifestIdRejected=true; }
      const countPhotos=()=>new Promise((resolve,reject)=>{const req=indexedDB.open("cabinet-photo-v1");req.onsuccess=()=>{const db=req.result;const tx=db.transaction("photos","readonly");const count=tx.objectStore("photos").count();tx.oncomplete=()=>{resolve(count.result);db.close()};tx.onerror=()=>reject(tx.error)};req.onerror=()=>reject(req.error)});
      let malformedFieldRejected=false;
      const beforeMalformedField=await countPhotos();
      try { await photos.stageLegacyBottlePhotos([{id:"bad-field",bottleImageUrl:123}]); }
      catch { malformedFieldRejected=true; }
      const malformedFieldUnchanged=(await countPhotos())===beforeMalformedField;
      const nullableFieldAccepted=(await photos.stageLegacyBottlePhotos([{id:"null-field",bottleImageUrl:null}])).length===0;
      let malformedManifestFieldRejected=false, malformedBackupFieldRejected=false;
      const invalidManifestSource=[{id:"bad-manifest",bottleImageUrl:123}];
      try { photos.validateStagedPhotoManifest(invalidManifestSource,[]); } catch { malformedManifestFieldRejected=true; }
      try { await photos.createLegacyPhotoBackupCopy(invalidManifestSource,[]); } catch { malformedBackupFieldRejected=true; }
      const beforeRejectedBatch=await countPhotos();
      const emptyBatch=await photos.stageLegacyBottlePhotos([{id:"no-photo",bottleImageUrl:"https://example.com/keep.jpg"}]);
      const emptyBatchUnchanged=(await countPhotos())===beforeRejectedBatch;
      let malformedBatchRejected=false;
      try {await photos.stageLegacyBottlePhotos([{id:"valid",bottleImageUrl:"data:image/png;base64,AQID"},{id:"invalid",bottleImageUrl:"data:image/png;base64,%%%"}]);} catch {malformedBatchRejected=true;}
      const rejectedBatchUnchanged=(await countPhotos())===beforeRejectedBatch;
      let firstMalformedRejected=false;
      try {await photos.stageLegacyBottlePhotos([{id:"invalid-first",bottleImageUrl:"data:image/png;base64,%%%"},{id:"valid-last",bottleImageUrl:"data:image/png;base64,AQID"}]);} catch {firstMalformedRejected=true;}
      const firstMalformedUnchanged=(await countPhotos())===beforeRejectedBatch;
      let uppercaseDataRejected=false, uppercaseManifestRejected=false;
      const uppercaseSource=[{id:"upper-data",bottleImageUrl:"DATA:image/png;base64,AQID"}];
      const beforeUppercase=await countPhotos();
      try { await photos.stageLegacyBottlePhotos(uppercaseSource); } catch { uppercaseDataRejected=true; }
      try { photos.validateStagedPhotoManifest(uppercaseSource,[]); } catch { uppercaseManifestRejected=true; }
      const uppercaseUnchanged=(await countPhotos())===beforeUppercase;
      return {getterReadOnce,verificationSnapshotIsolated,migrationEstimate,migrationEstimateUnchanged,estimateRejectedCorrupt,estimateRejectedDuplicate,invalidKeyRejected,invalidKeyPreserved,invalidKeyRecovery,storageReadOnly,invalidStoredPhotoRejected,corruptRecordStillPresent,restoredInspection,numericBottleIdRejected,blankBottleIdRejected,numericManifestIdRejected,malformedManifestFieldRejected,malformedBackupFieldRejected,malformedFieldRejected,malformedFieldUnchanged,nullableFieldAccepted,hugeMalformedRejected,nonStringRejected,raceTriggered,raceRejected,raceSourceIntact,uppercaseDataRejected,uppercaseManifestRejected,uppercaseUnchanged,manifestEditIsolated,concurrentEditIsolated,nestedCopyIsolated,firstMalformedRejected,firstMalformedUnchanged,backupRoundtrip,sourceStillIntact,incompleteBackupRejected,corruptBackupRejected,exportedLegacy,exportedJpeg,missingExportRejected,aliasedPhotoRejected,corruptManifestRejected,missingBlobRejected,missingManifestRejected,duplicateManifestRejected,staleManifestRejected,invalidManifestIdRejected,malformedReferenceRejected,emptyBatchUnchanged,emptyBatchLength:emptyBatch.length,malformedBatchRejected,rejectedBatchUnchanged,stagedFields:staged.map(item=>[item.bottleId,item.field]),stagedBytes,originalUntouched:JSON.stringify(originalBottles)===before,duplicateRejected,copied:Array.from(new Uint8Array(await copied.arrayBuffer())),copiedType:copied.type,invalidCopyRejected,legacy:Array.from(new Uint8Array(await legacy.arrayBuffer())),malformedRejected,oversizeLegacyRejected,unique:id1!==id2,first:Array.from(new Uint8Array(await read1.arrayBuffer())),second:Array.from(new Uint8Array(await read2.arrayBuffer())),types:[read1.type,read2.type],rejectedType,rejectedSize,rejectedMissing};
    });
    assert.deepEqual(result,{getterReadOnce:true,verificationSnapshotIsolated:true,migrationEstimate:{photoCount:2,totalBytes:6},migrationEstimateUnchanged:true,estimateRejectedCorrupt:true,estimateRejectedDuplicate:true,invalidKeyRejected:true,invalidKeyPreserved:true,invalidKeyRecovery:true,storageReadOnly:true,invalidStoredPhotoRejected:true,corruptRecordStillPresent:true,restoredInspection:true,numericBottleIdRejected:true,blankBottleIdRejected:true,numericManifestIdRejected:true,malformedManifestFieldRejected:true,malformedBackupFieldRejected:true,malformedFieldRejected:true,malformedFieldUnchanged:true,nullableFieldAccepted:true,hugeMalformedRejected:true,nonStringRejected:true,raceTriggered:true,raceRejected:true,raceSourceIntact:true,uppercaseDataRejected:true,uppercaseManifestRejected:true,uppercaseUnchanged:true,manifestEditIsolated:true,concurrentEditIsolated:true,nestedCopyIsolated:true,firstMalformedRejected:true,firstMalformedUnchanged:true,backupRoundtrip:true,sourceStillIntact:true,incompleteBackupRejected:true,corruptBackupRejected:true,exportedLegacy:"data:image/png;base64,AQID",exportedJpeg:"data:image/jpeg;base64,AQIDBA==",missingExportRejected:true,aliasedPhotoRejected:true,corruptManifestRejected:true,missingBlobRejected:true,missingManifestRejected:true,duplicateManifestRejected:true,staleManifestRejected:true,invalidManifestIdRejected:true,malformedReferenceRejected:true,emptyBatchUnchanged:true,emptyBatchLength:0,malformedBatchRejected:true,rejectedBatchUnchanged:true,stagedFields:[["a","bottleImageUrl"],["b","originalBottleImageUrl"]],stagedBytes:[[1,2,3],[1,2,4]],originalUntouched:true,duplicateRejected:true,copied:[1,2,3],copiedType:"image/png",invalidCopyRejected:true,legacy:[1,2,3],malformedRejected:true,oversizeLegacyRejected:true,unique:true,first:[1,2,3,4],second:[5,6,7],types:["image/jpeg","image/png"],rejectedType:true,rejectedSize:true,rejectedMissing:true});
    const capacity = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const source = [{id:"capacity-test",bottleImageUrl:"data:image/png;base64,AQID"}];
      const storage = navigator.storage;
      const descriptor = Object.getOwnPropertyDescriptor(storage,"estimate");
      try {
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:100,quota:105})});
        const insufficient = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:100,quota:1000})});
        const sufficient = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:100,quota:106})});
        const exactMargin = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:0,quota:Number.MAX_SAFE_INTEGER})});
        const maximumSafeQuota = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>{throw new Error("denied");}});
        const unknown = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:110,quota:100})});
        const inconsistent = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:1.5,quota:100})});
        const fractional = await photos.assessLegacyPhotoMigrationCapacity(source);
        Object.defineProperty(storage,"estimate",{configurable:true,value:async()=>({usage:Number.MAX_SAFE_INTEGER+1,quota:Number.MAX_SAFE_INTEGER+2})});
        const unsafe = await photos.assessLegacyPhotoMigrationCapacity(source);
        const empty = await photos.assessLegacyPhotoMigrationCapacity([]);
        return {insufficient,sufficient,exactMargin,maximumSafeQuota,unknown,inconsistent,fractional,unsafe,empty,source};
      } finally {
        if (descriptor) Object.defineProperty(storage,"estimate",descriptor);
        else delete storage.estimate;
      }
    });
    assert.deepEqual(capacity,{
      insufficient:{photoCount:1,totalBytes:3,capacity:"insufficient"},
      sufficient:{photoCount:1,totalBytes:3,capacity:"sufficient"},
      exactMargin:{photoCount:1,totalBytes:3,capacity:"sufficient"},
      maximumSafeQuota:{photoCount:1,totalBytes:3,capacity:"sufficient"},
      unknown:{photoCount:1,totalBytes:3,capacity:"unknown"},
      inconsistent:{photoCount:1,totalBytes:3,capacity:"unknown"},
      fractional:{photoCount:1,totalBytes:3,capacity:"unknown"},
      unsafe:{photoCount:1,totalBytes:3,capacity:"unknown"},
      empty:{photoCount:0,totalBytes:0,capacity:"sufficient"},
      source:[{id:"capacity-test",bottleImageUrl:"data:image/png;base64,AQID"}]
    });
    console.log("native photo blob store additive writes, reads and guards PASS");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
