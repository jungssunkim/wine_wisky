const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();await page.goto('http://127.0.0.1:5173');
  const result=await page.evaluate(async()=>{
   const {inspectLabelPhoto}=await import('/src/lib/labelPhotoQuality.ts');
   const c=document.createElement('canvas');c.width=900;c.height=1200;
   const x=c.getContext('2d');x.fillStyle='#151515';x.fillRect(0,0,c.width,c.height);
   const dark=await inspectLabelPhoto(c.toDataURL());
   x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);
   const bright=await inspectLabelPhoto(c.toDataURL());
   x.fillStyle='#242424';x.fillRect(0,0,450,1200);x.fillStyle='#c9c9c9';x.fillRect(450,0,450,1200);
   const source=c.toDataURL(),normal=await inspectLabelPhoto(source),crop=await inspectLabelPhoto(source,{left:0,right:0,top:60,bottom:10});
   return {dark,bright,normal,crop,unchanged:source===c.toDataURL()};
  });
  assert(result.dark.warnings.some(w=>w.includes('어두워요')));
  assert(result.bright.warnings.some(w=>w.includes('밝은 영역')));
  assert.equal(result.normal.warnings.length,0);
  assert.equal(result.crop.height,360);assert(result.unchanged);
  console.log('Label photo quality heuristics, selected region and no source mutation PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
