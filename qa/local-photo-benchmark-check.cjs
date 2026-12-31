const assert=require('node:assert/strict');
const {chromium}=require('@playwright/test');
const {validateManifest,benchmarkPhoto}=require('./local-photo-ocr-benchmark.cjs');
const {cases,renderLabel}=require('./ocr-fixtures.cjs');
(async()=>{
 const item={id:'fixture',photo:'synthetic.jpg',side:'back',language:'eng',expected:{abv:13.5,volumeMl:750},correction:{localLight:true}};
 assert.equal(validateManifest([item]).length,1);
 assert.throws(()=>validateManifest([item,item]),/duplicate/);
 assert.throws(()=>validateManifest([{...item,photo:'https://example.com/image.jpg'}]),/relative/);
 assert.throws(()=>validateManifest([{...item,expected:{unrecognized:1}}]),/confirmed/);
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:5173');
  const source=await page.evaluate(renderLabel,cases[1]);
  // The CLI shares the real OCR pipeline. Do not introduce private photos
  // into CI just to verify the benchmark runner.
  const result=await benchmarkPhoto(page,item,Buffer.from(source.split(',')[1],'base64'));
  assert(result.baseline.checks.every(c=>c.pass),JSON.stringify(result));
  assert.equal(result.adjusted.checks.length,2);
  assert(result.adjusted.ocrMs>=0);
  assert(!JSON.stringify(result).includes('synthetic.jpg'));
  console.log('Private local-photo OCR benchmark pipeline and report privacy PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
