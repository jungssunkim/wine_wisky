const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const first = new Blob([new Uint8Array([1,2,3,4])], {type:"image/jpeg"});
      const second = new Blob([new Uint8Array([5,6,7])], {type:"image/png"});
      const id1 = await photos.saveNativePhoto(first);
      const id2 = await photos.saveNativePhoto(second);
      const read1 = await photos.readNativePhoto(id1);
      const read2 = await photos.readNativePhoto(id2);
      let rejectedType=false, rejectedSize=false, rejectedMissing=false;
      try { await photos.saveNativePhoto(new Blob(["x"], {type:"text/plain"})); } catch { rejectedType=true; }
      try { await photos.saveNativePhoto(new Blob([new Uint8Array(12*1024*1024+1)], {type:"image/jpeg"})); } catch { rejectedSize=true; }
      try { await photos.readNativePhoto("00000000-0000-4000-8000-000000000000"); } catch { rejectedMissing=true; }
      const legacy=photos.decodeLegacyPhotoDataUrl("data:image/png;base64,AQID");
      const copiedId=await photos.copyLegacyPhotoToNativeStore("data:image/png;base64,AQID");
      const copied=await photos.readNativePhoto(copiedId);
      let invalidCopyRejected=false;
      try { await photos.copyLegacyPhotoToNativeStore("data:image/png;base64,%%%"); } catch { invalidCopyRejected=true; }
      let malformedRejected=false,oversizeLegacyRejected=false;
      try { photos.decodeLegacyPhotoDataUrl("data:image/png;base64,%%%"); } catch { malformedRejected=true; }
      try { photos.decodeLegacyPhotoDataUrl("data:image/png;base64,"+"AAAA".repeat(4*1024*1024+1)); } catch { oversizeLegacyRejected=true; }
      return {copied:Array.from(new Uint8Array(await copied.arrayBuffer())),copiedType:copied.type,invalidCopyRejected,legacy:Array.from(new Uint8Array(await legacy.arrayBuffer())),malformedRejected,oversizeLegacyRejected,unique:id1!==id2,first:Array.from(new Uint8Array(await read1.arrayBuffer())),second:Array.from(new Uint8Array(await read2.arrayBuffer())),types:[read1.type,read2.type],rejectedType,rejectedSize,rejectedMissing};
    });
    assert.deepEqual(result,{copied:[1,2,3],copiedType:"image/png",invalidCopyRejected:true,legacy:[1,2,3],malformedRejected:true,oversizeLegacyRejected:true,unique:true,first:[1,2,3,4],second:[5,6,7],types:["image/jpeg","image/png"],rejectedType:true,rejectedSize:true,rejectedMissing:true});
    console.log("native photo blob store additive writes, reads and guards PASS");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
