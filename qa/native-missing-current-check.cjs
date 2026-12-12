const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:5173");
    const result = await page.evaluate(async () => {
      const { bottles } = await import("/src/data/mockBottles.ts");
      const { readPreviousNativeSnapshot, readNativeSnapshot } = await import("/src/lib/nativeStore.ts");
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open("cabinet-native-v2", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("snapshots");
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const previous = { version: 1, bottles: [bottles[0]] };
      await new Promise((resolve, reject) => {
        const tx = db.transaction("snapshots", "readwrite");
        tx.objectStore("snapshots").put(previous, "previous");
        tx.objectStore("snapshots").delete("current");
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      const saved = await readPreviousNativeSnapshot();
      const missing = await readNativeSnapshot();
      return { previousValid: saved?.bottles[0]?.id === bottles[0].id, currentMissing: missing === undefined };
    });
    assert.deepEqual(result, { previousValid: true, currentMissing: true });
    await page.addInitScript(() => { window.Capacitor = { getPlatform: () => "android" }; });
    await page.reload();
    await page.getByText("현재 저장본이 없어 자동 초기화를 중단했습니다.", { exact: false }).waitFor({ timeout: 10000 });
    const after = await page.evaluate(async () => {
      const s = await import("/src/lib/nativeStore.ts");
      return { currentMissing: (await s.readNativeSnapshot()) === undefined, previousValid: (await s.readPreviousNativeSnapshot())?.bottles.length === 1 };
    });
    assert.deepEqual(after, { currentMissing: true, previousValid: true });
    const recovered = await page.evaluate(async () => {
      const s = await import("/src/lib/nativeStore.ts");
      const previous = await s.readPreviousNativeSnapshot();
      await s.restoreBlockedNativeSnapshot(previous);
      const current = await s.readNativeSnapshot();
      const preserved = await s.readPreviousNativeSnapshot();
      return { restored: current?.bottles[0]?.id === previous.bottles[0].id, previousPreserved: preserved?.bottles[0]?.id === previous.bottles[0].id };
    });
    assert.deepEqual(recovered, { restored: true, previousPreserved: true });
    const fs = require("node:fs");
    const source = fs.readFileSync("src/hooks/useCabinet.ts", "utf8");
    assert.match(source, /if\(!data\)\{const previous=await readPreviousNativeSnapshot\(\);if\(previous\)throw new Error\(/);
    assert.match(source, /직전 정상 저장본을 먼저 백업해 주세요/);
    console.log("missing-current previous-snapshot protection PASS");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
