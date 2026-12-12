const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

// Isolated, disposable browser profile; no real user data is accessed.
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const source = "data:image/png;base64,AQID";
      const storage = navigator.storage;
      const original = Object.getOwnPropertyDescriptor(storage, "estimate");
      const before = await photos.inspectNativePhotoStorage();
      let refused = false;
      try {
        Object.defineProperty(storage, "estimate", {
          configurable: true, value: async () => ({ usage: 99, quota: 100 })
        });
        await photos.copyLegacyPhotoToNativeStore(source);
      } catch (error) {
        refused = /저장공간/.test(String(error));
      } finally {
        if (original) Object.defineProperty(storage, "estimate", original);
        else delete storage.estimate;
      }
      const afterRefusal = await photos.inspectNativePhotoStorage();
      // A direct camera/gallery write must also fail before touching IndexedDB.
      let directRefused = false;
      try {
        Object.defineProperty(storage, "estimate", { configurable: true, value: async () => ({ usage: 99, quota: 100 }) });
        await photos.saveNativePhoto(new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }));
      } catch (error) {
        directRefused = /저장공간/.test(String(error));
      } finally {
        if (original) Object.defineProperty(storage, "estimate", original);
        else delete storage.estimate;
      }
      const afterDirectRefusal = await photos.inspectNativePhotoStorage();
      // A normal capacity estimate still permits an exact-byte copy.
      const id = await photos.copyLegacyPhotoToNativeStore(source);
      const exported = await photos.exportNativePhotoDataUrl(id);
      const afterSuccess = await photos.inspectNativePhotoStorage();
      return { refused, directRefused, before, afterRefusal, afterDirectRefusal, afterSuccess, exported, source };
    });
    assert.equal(result.refused, true, "Known insufficient capacity must refuse single-photo migration");
    assert.equal(result.directRefused, true, "Known insufficient capacity must refuse direct photo writes");
    assert.deepEqual(result.afterDirectRefusal, result.before, "Rejected direct photo save must not write a blob");
    assert.deepEqual(result.afterRefusal, result.before, "Rejected migration must not create a stored blob");
    assert.equal(result.afterSuccess.photoCount, result.before.photoCount + 1);
    assert.equal(result.exported, result.source, "Successful migration must retain exact legacy photo bytes");
    console.log("Single-photo quota preflight and legacy data preservation: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
