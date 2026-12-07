const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
 const browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
 try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result = await page.evaluate(async () => {
   const { shareBackup } = await import("/src/lib/nativeBridge.ts");
   const original = window.Capacitor;
   const writes = [];
   const shares = [];
   window.Capacitor = { getPlatform: () => "android", Plugins: {
    Filesystem: { writeFile: async args => { writes.push(args); return { uri: "file:///cache/backup.json" }; } },
    Share: { share: async args => { shares.push(args); } }
   }};
   try {
    let traversalRejected = false, oversizeRejected = false, hiddenRejected = false, wrongExtensionRejected = false, malformedRejected = false, emptyRejected = false;
    try { await shareBackup("../escape.json", "{}"); } catch { traversalRejected = true; }
    try { await shareBackup(".secret.json", "{}"); } catch { hiddenRejected = true; }
    try { await shareBackup("backup.json", "한".repeat(4 * 1024 * 1024)); } catch { oversizeRejected = true; }
    try { await shareBackup("backupXjson", "{}"); } catch { wrongExtensionRejected = true; }
    try { await shareBackup("backup.json", "{broken"); } catch { malformedRejected = true; }
    try { await shareBackup("backup.json", ""); } catch { emptyRejected = true; }
    const noWritesOnInvalid = writes.length === 0 && shares.length === 0;
    let missingUriRejected = false;
    window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return {}; };
    try { await shareBackup("backup.json", "{}"); } catch { missingUriRejected = true; }
    const noShareWithoutUri = shares.length === 0;
    window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return { uri: "file:///cache/backup.json" }; };
    writes.length = 0;
    const valid = await shareBackup("술장-2026-12-07.json", "{}");
    return { missingUriRejected, noShareWithoutUri, traversalRejected, hiddenRejected, oversizeRejected, wrongExtensionRejected, malformedRejected, emptyRejected, noWritesOnInvalid, valid,
      writes: writes.length, shares: shares.length, cache: writes[0]?.directory === "CACHE" };
   } finally { window.Capacitor = original; }
  });
  assert.deepEqual(result, { missingUriRejected: true, noShareWithoutUri: true, traversalRejected: true, hiddenRejected: true, oversizeRejected: true, wrongExtensionRejected: true, malformedRejected: true, emptyRejected: true,
   noWritesOnInvalid: true, valid: true, writes: 1, shares: 1, cache: true });
  console.log("native backup share path and size guards PASS");
 } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
