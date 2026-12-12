const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const store = await import("/src/lib/nativeStore.ts");
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open("cabinet-native-v2", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("snapshots");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("snapshots", "readwrite");
        tx.objectStore("snapshots").put({ damaged: "legacy-unknown-key" }, "unexpected-recovery");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      let refused = false;
      try { await store.writeNativeSnapshot({ version: 1, bottles: [] }, undefined); }
      catch { refused = true; }
      const check = await new Promise((resolve, reject) => {
        const request = indexedDB.open("cabinet-native-v2", 1);
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction("snapshots", "readonly");
          const current = tx.objectStore("snapshots").get("current");
          const original = tx.objectStore("snapshots").get("unexpected-recovery");
          tx.oncomplete = () => { resolve({ current: current.result, original: original.result }); db.close(); };
          tx.onerror = () => reject(tx.error);
        };
        request.onerror = () => reject(request.error);
      });
      return { refused, currentAbsent: check.current === undefined, originalPreserved: check.original?.damaged === "legacy-unknown-key" };
    });
    assert.deepEqual(result, { refused: true, currentAbsent: true, originalPreserved: true });
    console.log("unknown native record initialization guard PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
