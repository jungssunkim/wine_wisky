// Optional private-photo regression runner. Never commit the manifest, photos,
// or report. Runs against the local Vite server, not a hosted service.
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('@playwright/test');
const allowedFields=new Set(['name','brand','category','style','ingredients','vintage','country','region','ageYears','abv','volumeMl']);
const languages=new Set(['eng','kor','jpn','chi_sim','spa','fra','ita','deu','por']);
const MAX_BYTES=20*1024*1024;
function validateManifest(value){
 if(!Array.isArray(value)||!value.length||value.length>100)throw Error('Expected 1–100 photo cases');
 const ids=new Set();
 return value.map((item,i)=>{
  if(!item||typeof item.id!=='string'||!item.id.trim()||ids.has(item.id))throw Error('Invalid/duplicate case ID at '+i);
  ids.add(item.id);
  if(typeof item.photo!=='string'||!item.photo||path.isAbsolute(item.photo)||item.photo.includes('://'))throw Error('Use a local relative photo path');
  if(!['front','back'].includes(item.side)||!languages.has(item.language))throw Error('Invalid side or language');
  const expected=Object.entries(item.expected??{});
  if(!expected.length||expected.some(([field,v])=>!allowedFields.has(field)||!(typeof v==='string'||typeof v==='number'&&Number.isFinite(v))))throw Error('Expected confirmed label fields');
  return {...item,expected:Object.fromEntries(expected)};
 });
}
async function benchmarkPhoto(page,item,bytes){
 return page.evaluate(async ({item,base64})=>{
  const {prepareLabelPhoto}=await import('/src/lib/bottlePhoto.ts');
  const {prepareLabelImages}=await import('/src/lib/labelImage.ts');
  const {readLabel}=await import('/src/lib/labelOcr.ts');
  const {extractLabelFields}=await import('/src/lib/labelFields.ts');
  const data=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  const start=performance.now();
  const {ocrSource}=await prepareLabelPhoto(new File([data],item.photo,{type:''}));
  const decodeMs=Math.round(performance.now()-start);
  const run=async(crop,correction)=>{
   const begin=performance.now();
   const images=await prepareLabelImages(ocrSource,crop,correction);
   const preprocessMs=Math.round(performance.now()-begin);
   const ocrStarted=performance.now();
   const text=await readLabel(images.primary,()=>{},item.language,images.retry,item.side).promise;
   const fields=extractLabelFields(text);
   const checks=Object.entries(item.expected).map(([field,expected])=>({field,pass:fields[field]===expected}));
   return {preprocessMs,ocrMs:Math.round(performance.now()-ocrStarted),checks};
  };
  const baseline=await run(false,{});
  const adjusted=item.crop||item.correction?await run(item.crop??false,item.correction??{}):undefined;
  return {id:item.id,decodeMs,baseline,adjusted};
 },{item,base64:bytes.toString('base64')});
}
async function main(){
 const manifest=process.argv[2];
 if(!manifest)throw Error('Usage: node qa/local-photo-ocr-benchmark.cjs /local/private/manifest.json');
 const items=validateManifest(JSON.parse(fs.readFileSync(manifest,'utf8')));
 const dir=fs.realpathSync(path.dirname(path.resolve(manifest)));
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 const report=[];
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  for(const item of items){
   const file=fs.realpathSync(path.resolve(dir,item.photo));
   if(!file.startsWith(dir+path.sep))throw Error('Photo must stay inside the manifest directory');
   const stat=fs.statSync(file);
   if(!stat.isFile()||stat.size<1||stat.size>MAX_BYTES)throw Error('Invalid image size');
   report.push(await benchmarkPhoto(page,item,fs.readFileSync(file)));
  }
 }finally{await browser.close();}
 // Local report deliberately excludes images, paths, raw OCR text and actual
 // or expected field values. It reports only match/mismatch and latency.
 const result={synthetic:false,engine:'Tesseract browser',cases:report};
 console.log(JSON.stringify(result,null,2));
 if(report.some(row=>(row.adjusted??row.baseline).checks.some(c=>!c.pass)))process.exitCode=1;
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exit(1)});
module.exports={validateManifest,benchmarkPhoto};
