
// Quick pour must preserve the existing bottle, record an opening date, and
// clamp at zero instead of producing negative remaining volume.
const detail=fs.readFileSync("src/App.tsx","utf8");
const pour=detail.slice(detail.indexOf("async function recordPour("),detail.indexOf("  useAndroidBack(10",detail.indexOf("async function recordPour(")));
assertGuard.match(pour,/pourSaving \|\| bottle\.status !== "owned"/);
assertGuard.match(pour,/remainingMl: Math\.max\(0, remaining - ml\)/);
assertGuard.match(pour,/openedAt: bottle\.openedAt \|\| new Date\(\)/);
assertGuard.match(pour,/finally \{ setPourSaving\(false\); \}/);
assertGuard.match(detail,/onClick=\{\(\) => void recordPour\(30\)\}/);
assertGuard.match(detail,/onClick=\{\(\) => void recordPour\(50\)\}/);
assertGuard.match(detail,/bottle\.status === "owned" && <section className="detail-section" aria-label="빠른 잔량 기록"/);
assertGuard.equal(Math.max(0, 25-50),0);
assertGuard.equal(Math.max(0, 700-30),670);
console.log("quick pour safety and UI regression PASS");
const fs=require("node:fs");
const hook=fs.readFileSync("src/hooks/useCabinet.ts","utf8");
const assertGuard=require("node:assert/strict");
assertGuard.match(hook,/addBottle:.*snapshot\.bottles\.some\(b => b\.id === bottle\.id\).*Promise\.resolve\(false\)/);
assertGuard.match(hook,/updateBottle:.*snapshot\.bottles\.some\(b => b\.id === bottle\.id\).*Promise\.resolve\(false\)/);
const {chromium}=require('@playwright/test');const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});try{const page=await browser.newPage({viewport:{width:390,height:844}});await page.goto('http://127.0.0.1:5173');const result=await page.evaluate(async()=>{const {parseBackup,serializeBackup,isImportable}=await import('/src/lib/cabinetData.ts');const {bottles}=await import('/src/data/mockBottles.ts');const b={...bottles[0],quantity:3};return {quantity:parseBackup(serializeBackup([b]))[0].quantity,invalid:!isImportable({...b,quantity:-1})&&!isImportable({...b,quantity:1.5})};});assert.equal(result.quantity,3);assert(result.invalid);console.log('inventory backup and validation PASS');await page.close();}finally{await browser.close();}})().catch(e=>{console.error(e);process.exit(1)});
