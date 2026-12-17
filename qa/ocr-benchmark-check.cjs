const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {cases,stressCases,renderLabel}=require('./ocr-fixtures.cjs');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const report=[];
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  for(const fixture of [...cases,...stressCases]){
   const source=await page.evaluate(renderLabel,fixture);
   const result=await page.evaluate(async ({source,side})=>{
    const {prepareLabelImages}=await import('/src/lib/labelImage.ts');
    const {readLabel}=await import('/src/lib/labelOcr.ts');
    const {extractLabelFields}=await import('/src/lib/labelFields.ts');
    const input=await prepareLabelImages(source);
    const started=performance.now();
    const text=await readLabel(input.primary,()=>{},'eng',input.retry,side).promise;
    return {text,fields:extractLabelFields(text),elapsedMs:Math.round(performance.now()-started)};
   },{source,side:fixture.side});
   const checks=Object.entries(fixture.expected).map(([field,expected])=>({field,expected,actual:result.fields[field]??null,pass:result.fields[field]===expected}));
   report.push({id:fixture.id,degradation:fixture.degradation??'baseline',engine:'Tesseract',elapsedMs:result.elapsedMs,text:result.text,checks});
  }
  fs.writeFileSync('/tmp/cabinet-ocr-benchmark.json',JSON.stringify({synthetic:true,cases:report},null,2));
  for(const row of report){
   const passed=row.checks.filter(c=>c.pass).length;
   console.log('OCR BENCHMARK '+row.id+': '+passed+'/'+row.checks.length+' fields; '+row.elapsedMs+'ms');
  }
  const passed=report.flatMap(row=>row.checks).filter(check=>check.pass).length;
  const total=report.flatMap(row=>row.checks).length;
  console.log('OCR BENCHMARK TOTAL: '+passed+'/'+total+' fields across '+report.length+' synthetic images');
  const failures=report.filter(row=>row.checks.some(check=>!check.pass));
  assert.equal(failures.length,0,JSON.stringify(failures));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
