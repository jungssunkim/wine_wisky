const { chromium } = require("@playwright/test");
const assert = require("node:assert/strict");
(async () => {
 const browser = await chromium.launch({ headless:true, args:["--no-sandbox"] });
 try {
  const page = await browser.newPage({viewport:{width:390,height:844}});
  await page.addInitScript(()=>{window.Capacitor={getPlatform:()=>"android",isPluginAvailable:()=>false};});
  await page.goto("http://127.0.0.1:5173");
  const trialButton=page.getByRole("button",{name:"예시 술장 체험",exact:true});
  await trialButton.waitFor();
  const read=()=>page.evaluate(async()=>JSON.stringify(await (await import("/src/lib/nativeStore.ts")).readNativeSnapshot()));
  const initial=await read();
  assert.equal(JSON.parse(initial).bottles.length,0,"fresh actual cabinet is empty");
  const fixture=await page.evaluate(async()=>{
   const {createDemoBottles}=await import("/src/data/demoBottles.ts"),{inspectBackup}=await import("/src/lib/cabinetData.ts"),{analyzeTastings}=await import("/src/lib/tastingInsights.ts");
   const records=createDemoBottles(new Date(2026,11,27));
   return {valid:inspectBackup(records).ready,owned:records.filter(b=>b.status==="owned").reduce((n,b)=>n+b.quantity,0),all:analyzeTastings(records,"all","all","2026-12-27").sessions,recent:analyzeTastings(records,"30","all","2026-12-27").sessions};
  });
  assert.deepEqual(fixture,{valid:true,owned:12,all:13,recent:9});
  await trialButton.click();
  await page.getByText("12병의 컬렉션",{exact:true}).waitFor();
  await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByRole("textbox",{name:"구매 예정 제품명"}).fill("체험 QA");
  await page.getByRole("button",{name:"위시리스트 추가",exact:true}).click();
  await page.getByRole("button",{name:"체험 QA · 구매 예정",exact:true}).waitFor();
  assert.equal(await read(),initial,"trial write must not modify IndexedDB");
  await page.getByRole("button",{name:"백업·복원",exact:true}).click();
  await page.getByRole("heading",{name:"실제 술장 보호"}).waitFor();
  assert.equal(await page.getByRole("button",{name:"백업 파일 저장",exact:true}).count(),0);
  await page.getByRole("button",{name:"내 실제 술장",exact:true}).click();
  await trialButton.waitFor();
  await page.getByRole("button",{name:"MY",exact:true}).click();
  assert.equal(await page.getByRole("button",{name:"체험 QA · 구매 예정",exact:true}).count(),0);
  assert.equal(await read(),initial);
  console.log("Demo fixture, date filters, trial registration, backup isolation, and actual storage preservation PASS");
 } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
