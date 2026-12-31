const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
 const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
 try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result = await page.evaluate(async () => {
   const { supportedPhotoFile, prepareBottlePhoto } = await import("/src/lib/bottlePhoto.ts");
   const png = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0]);
   const jpeg = new Uint8Array([255,216,255,217]);
   const heic = new Uint8Array([0,0,0,24,102,116,121,112,104,101,105,99,0,0,0,0,0,0,0,0,0,0,0,0]);
   const genericHeif = new Uint8Array([0,0,0,24,102,116,121,112,109,105,102,49,0,0,0,0,0,0,0,0,0,0,0,0]);
   const genericSequence = new Uint8Array([0,0,0,24,102,116,121,112,109,115,102,49,0,0,0,0,0,0,0,0,0,0,0,0]);
   const genericWithHeic = new Uint8Array([0,0,0,24,102,116,121,112,109,105,102,49,0,0,0,0,104,101,105,99,0,0,0,0]);
   const spoofedHeic = new Uint8Array([0,0,0,24,102,116,121,112,106,117,110,107,0,0,0,0,0,0,0,0,0,0,0,0]);
   const compatibleHeic = new Uint8Array([0,0,0,24,102,116,121,112,105,115,111,109,0,0,0,0,104,101,105,99,0,0,0,0]);
   const html = new TextEncoder().encode("<html>not a photo</html>");
   const file = (bytes,type) => new File([bytes],"photo.jpg",{type});
   const cases = [
    [file(heic,"image/heic"),true],
    [file(compatibleHeic,"application/octet-stream"),true],
    [file(genericHeif,"image/heif"),false],
    [file(genericSequence,"image/heif"),false],
    [file(genericWithHeic,"image/heif"),true],
    [file(heic,""),true],
    [file(heic,"application/octet-stream"),true],
    [file(spoofedHeic,"image/heic"),false],
    [file(png,"image/heic"),true],
    [file(heic,"image/jpeg"),true],
    [file(png,"image/png"),true],
    [file(png,""),true],
    [file(png,"application/octet-stream"),true],
    [file(jpeg,"image/jpeg"),true],
    [file(html,"image/jpeg"),false],
    [file(png,"image/jpeg"),true],
    [file(jpeg,"image/png"),true],
    [file(html,""),false],
    [file(png,"text/html"),false]
   ];
   // A Galaxy high-resolution JPEG can be larger than the old 10MB import limit.
   // Check the source-byte boundary without decoding a synthetic image.
   const galaxyPhoto = new File([jpeg, new Uint8Array(12*1024*1024)],"galaxy.jpg",{type:"image/jpeg"});
   const oversizedPhoto = new File([jpeg, new Uint8Array(20*1024*1024)],"too-large.jpg",{type:"image/jpeg"});
   const largeAccepted = await supportedPhotoFile(galaxyPhoto);
   const oversizedRejected = !(await supportedPhotoFile(oversizedPhoto));
   const verdicts = await Promise.all(cases.map(async ([f,expected]) => (await supportedPhotoFile(f)) === expected));
   const {hasHeicBrand} = await import("/src/lib/bottlePhoto.ts");
   const completeHeicHeader = hasHeicBrand(compatibleHeic) && !hasHeicBrand(compatibleHeic.slice(0,12));
   let invalidRejected = false;
   try { await prepareBottlePhoto(file(html,"image/jpeg")); }
   catch(e) { invalidRejected = /JPG, PNG, WebP/.test(String(e)); }
   // Invalid HEIC must fail before the decoder is invoked.
   let invalidHeicRejected = false;
   try { await prepareBottlePhoto(file(spoofedHeic,"image/heic")); }
   catch(e) { invalidHeicRejected = /HEIC/.test(String(e)); }
   return {verdicts,completeHeicHeader,invalidRejected,invalidHeicRejected,largeAccepted,oversizedRejected};
  });
  assert.equal(result.completeHeicHeader,true,"HEIC compatible brand requires the complete ftyp header");
  assert.ok(result.verdicts.every(Boolean),"camera/gallery must trust valid image signatures despite stale image MIME");
  assert.equal(result.largeAccepted,true,"12MB Galaxy JPEG should reach on-device compression");
  assert.equal(result.oversizedRejected,true,"over 20MB source must be rejected before decode");
  assert.equal(result.invalidHeicRejected,true,"invalid HEIC must be rejected before decode");
  assert.equal(result.invalidRejected,true,"invalid image must not enter photo editor");
  console.log("camera/gallery file signature regression PASS");
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
