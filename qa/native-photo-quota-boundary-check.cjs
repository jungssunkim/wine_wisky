const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const photos = await import("/src/lib/nativePhotoStore.ts");
      const bottles = [{ id: "quota-boundary", bottleImageUrl: "data:image/png;base64,AQID" }];
      const before = JSON.stringify(bottles);
      const original = Object.getOwnPropertyDescriptor(navigator, "storage");
      const outcomes = [];
      try {
        for (const [usage, quota, expected] of [
          [94, 100, "sufficient"], // exactly twice the three-byte payload
          [95, 100, "insufficient"],
          [0, Number.MAX_SAFE_INTEGER, "sufficient"],
          [0, Number.MAX_SAFE_INTEGER + 1, "unknown"],
          [101, 100, "unknown"]
        ]) {
          Object.defineProperty(navigator, "storage", {
            configurable: true, value: { estimate: async () => ({ usage, quota }) }
          });
          const actual = await photos.assessLegacyPhotoMigrationCapacity(bottles);
          outcomes.push(actual.capacity === expected && actual.photoCount === 1 && actual.totalBytes === 3);
        }
      } finally {
        if (original) Object.defineProperty(navigator, "storage", original);
        else delete navigator.storage;
      }
      return { outcomes, sourceUnchanged: JSON.stringify(bottles) === before };
    });
    assert.ok(result.sourceUnchanged, "Preflight must not mutate the source bottles");
    assert.ok(result.outcomes.every(Boolean), "Storage quota boundary or unsafe estimate was misclassified");
    console.log("Photo migration quota boundaries: passed");
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
