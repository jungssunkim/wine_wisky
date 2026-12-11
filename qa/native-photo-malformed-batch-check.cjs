const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

// Corrupt late input must never leave partially staged photos.
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const before = await photos.inspectNativePhotoStorage();
      const valid = "data:image/png;base64,AQID";
      const invalid = [
        "data:image/png;base64,AQI=" + "=",
        "data:image/png;base64,AQID!",
        "data:image/png;base64,AQI",
        "data:image/svg+xml;base64,AQID"
      ];
      const failures = [];
      for (const [index, dataUrl] of invalid.entries()) {
        let rejected = false;
        try {
          await photos.stageLegacyBottlePhotos([
            { id: "valid-" + index, bottleImageUrl: valid },
            { id: "invalid-" + index, originalBottleImageUrl: dataUrl }
          ]);
        } catch { rejected = true; }
        failures.push(rejected);
      }
      const after = await photos.inspectNativePhotoStorage();
      return { before, after, failures };
    });
    assert.deepEqual(result.failures, [true, true, true, true], "Malformed late photos must fail staging");
    assert.deepEqual(result.after, result.before, "Rejected batch must not write earlier valid photos");
    console.log("Malformed late-photo batch atomicity: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
