const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync("src/hooks/useCabinet.ts", "utf8");
assert.match(source, /parsed\.bottles\.length > MAX_BACKUP_BOTTLES/);
(async () => {
 const browser = await chromium.launch({headless:true,args:["--no-sandbox"]});
 try {
  const page = await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const original = JSON.stringify({version:1,bottles:Array.from({length:1001},()=>null)});
  await page.evaluate(value=>localStorage.setItem("wine-wisky:cabinet:v1",value),original);
  await page.reload();
  const state = await page.evaluate(() => ({
   unchanged:localStorage.getItem("wine-wisky:cabinet:v1") === JSON.stringify({version:1,bottles:Array.from({length:1001},()=>null)}),
   warning:document.body.innerText.includes("저장된 술장을 읽을 수 없습니다")
  }));
  assert.deepEqual(state,{unchanged:true,warning:true});
  console.log("oversized legacy snapshot protection PASS");
 } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
