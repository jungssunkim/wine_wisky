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
   const validBackup = JSON.stringify({format:"wine-wisky-cabinet",version:1,bottles:[]});
   const shares = [];
   window.Capacitor = { getPlatform: () => "android", Plugins: {
    Filesystem: { writeFile: async args => { writes.push(args); return { uri: "file:///cache/backup.json" }; } },
    Share: { share: async args => { shares.push(args); } }
   }};
   try {
    let traversalRejected = false, oversizeRejected = false, hiddenRejected = false, wrongExtensionRejected = false, malformedRejected = false, emptyRejected = false;
    try { await shareBackup("../escape.json", validBackup); } catch { traversalRejected = true; }
    try { await shareBackup(".secret.json", validBackup); } catch { hiddenRejected = true; }
    try { await shareBackup("backup.json", "한".repeat(4 * 1024 * 1024)); } catch { oversizeRejected = true; }
    try { await shareBackup("backupXjson", validBackup); } catch { wrongExtensionRejected = true; }
    try { await shareBackup("backup.json", "{broken"); } catch { malformedRejected = true; }
    try { await shareBackup("backup.json", ""); } catch { emptyRejected = true; }
    const noWritesOnInvalid = writes.length === 0 && shares.length === 0;
    let scalarRejected = false, foreignRejected = false, invalidBottleRejected = false;
    try { await shareBackup("backup.json", "123"); } catch { scalarRejected = true; }
    try { await shareBackup("backup.json", JSON.stringify({version:1,format:"other-app",bottles:[]})); } catch { foreignRejected = true; }
    try { await shareBackup("backup.json", JSON.stringify({version:1,bottles:[{}]})); } catch { invalidBottleRejected = true; }
    const noWritesOnBadSchema = writes.length === 0 && shares.length === 0;
    let missingUriRejected = false;
    window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return {}; };
    try { await shareBackup("backup.json", validBackup); } catch { missingUriRejected = true; }
    const noShareWithoutUri = shares.length === 0;
    let unsafeUriRejected = true;
    for (const uri of ["https://example.com/backup.json", "javascript:alert(1)", "file:///cache/backup.json\nhttps://example.com", "file://remote-host/cache/backup.json", "file:///cache/backup.json#fragment", "content://provider", "content:///backup.json", "content://provider/backup.json?redirect=https://example.com"]) {
     window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return {uri}; };
     try { await shareBackup("backup.json", validBackup); unsafeUriRejected = false; } catch {}
    }
    const noShareWithUnsafeUri = shares.length === 0;
    window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return { uri: "content://app.provider/backup.json" }; };
    const contentUriValid = await shareBackup("backup.json", validBackup);
    window.Capacitor.Plugins.Filesystem.writeFile = async args => { writes.push(args); return { uri: "file:///cache/backup.json" }; };
    writes.length = 0;
    const valid = await shareBackup("술장-2026-12-07.json", validBackup);
    return { scalarRejected, foreignRejected, invalidBottleRejected, noWritesOnBadSchema, missingUriRejected, noShareWithoutUri, unsafeUriRejected, noShareWithUnsafeUri, contentUriValid, traversalRejected, hiddenRejected, oversizeRejected, wrongExtensionRejected, malformedRejected, emptyRejected, noWritesOnInvalid, valid,
      writes: writes.length, shares: shares.length, cache: writes[0]?.directory === "CACHE" };
   } finally { window.Capacitor = original; }
  });
  assert.deepEqual(result, { scalarRejected: true, foreignRejected: true, invalidBottleRejected: true, noWritesOnBadSchema: true, missingUriRejected: true, noShareWithoutUri: true, unsafeUriRejected: true, noShareWithUnsafeUri: true, contentUriValid: true, traversalRejected: true, hiddenRejected: true, oversizeRejected: true, wrongExtensionRejected: true, malformedRejected: true, emptyRejected: true,
   noWritesOnInvalid: true, valid: true, writes: 1, shares: 2, cache: true });
  const repeated = await page.evaluate(async () => {
   const {shareBackup}=await import("/src/lib/nativeBridge.ts");
   const previous=window.Capacitor,writes=[];
   window.Capacitor={getPlatform:()=>"android",Plugins:{
    Filesystem:{writeFile:async args=>{writes.push(args);return {uri:"file:///cache/backup.json"};}},
    Share:{share:async()=>{}}
   }};
   try {
    const backup=JSON.stringify({format:"wine-wisky-cabinet",version:1,bottles:[]});
    await shareBackup("wine-wisky-backup-2026-12-08.json",backup);
    await shareBackup("wine-wisky-backup-2026-12-08.json",backup);
    return writes.length===2 && writes[0].path!==writes[1].path &&
      writes.every(x=>/^wine-wisky-backup-2026-12-08-[0-9a-f-]{36}\\.json$/.test(x.path)&&x.data===backup&&x.directory==="CACHE");
   }finally{window.Capacitor=previous;}
  });
  assert.equal(repeated,true,"repeated backups must use separate cache files");
  const recovery = await page.evaluate(async () => {
   const {shareUnreadableRecovery,shareBackup} = await import("/src/lib/nativeBridge.ts");
   const previous=window.Capacitor, writes=[],shares=[];
   window.Capacitor={getPlatform:()=> "android",Plugins:{
    Filesystem:{writeFile:async args=>{writes.push(args);return {uri:"file:///cache/recovery.txt"};}},
    Share:{share:async args=>{shares.push(args);}}
   }};
   try {
    const raw="{invalid-json\\n원본 그대로";
    let ordinaryRejected=false;
    try{await shareBackup("normal.json",raw);}catch{ordinaryRejected=true;}
    const exported=await shareUnreadableRecovery(raw);
    const exact=exported&&writes.length===1&&writes[0].data===raw&&writes[0].directory==="CACHE"&&writes[0].path.endsWith(".txt")&&shares.length===1;
    const firstPath=writes[0].path;
    await shareUnreadableRecovery(raw);
    const distinct=writes.length===2&&writes[1].path!==firstPath&&/^wine-wisky-unreadable-[0-9a-f-]{36}\.txt$/.test(firstPath);
    let oversizedRejected=false;
    try{await shareUnreadableRecovery("가".repeat(4*1024*1024));}catch{oversizedRejected=true;}
    return {ordinaryRejected,exact,distinct,oversizedRejected,unchanged:writes.length===2};
   }finally{window.Capacitor=previous;}
  });
  assert.deepEqual(recovery,{ordinaryRejected:true,exact:true,distinct:true,oversizedRejected:true,unchanged:true});
  console.log("native backup share URI and schema guards PASS");
 } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
