const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
 for(const width of [360,390,412,430]){
 const page=await browser.newPage({viewport:{width,height:844}});
 await page.goto('http://127.0.0.1:5173');
 const result=await page.evaluate(async()=>{
 const {parseBackup,serializeBackup,isImportable}=await import('/src/lib/cabinetData.ts');
 const {categories}=await import('/src/data/categories.ts');
 const {bottles}=await import('/src/data/mockBottles.ts');
 const b={...bottles[0],category:'makgeolli',openedAt:'2026-12-01',remainingMl:200,bestBefore:'2026-12-10',pasteurization:'unpasteurized',style:'탁주',ingredients:'쌀',storageMethod:'냉장',tastings:[{id:'t1',date:'2026-12-01',rating:4,note:'쌀 향',flavors:['곡물'],serving:'기타'}]};
 const copy=parseBackup(serializeBackup([b]))[0];
 return {count:categories.length,copy,invalid:!isImportable({...b,remainingMl:999999})&&!isImportable({...b,bestBefore:'2026-02-30'}),old:parseBackup(serializeBackup(bottles)).length};
 });
 assert.equal(result.count,19);assert.equal(result.copy.category,'makgeolli');assert.equal(result.copy.remainingMl,200);assert.equal(result.copy.tastings[0].note,'쌀 향');assert(result.invalid);assert.equal(result.old,8);
 await page.close();console.log(width+'px extended metadata and backup PASS');
 }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
