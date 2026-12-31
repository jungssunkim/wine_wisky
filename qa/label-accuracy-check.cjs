const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  const result=await page.evaluate(async()=>{
   const {prepareLabelPhoto}=await import('/src/lib/bottlePhoto.ts');
   const {prepareLabelImages,prepareLabelInput}=await import('/src/lib/labelImage.ts');
   const canvas=document.createElement('canvas');canvas.width=1600;canvas.height=2400;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#57534e';ctx.fillRect(0,0,1600,2400);
   ctx.fillStyle='#e9d8b1';ctx.fillRect(360,210,880,1980);
   ctx.textAlign='center';ctx.fillStyle='#53271d';ctx.font='italic 100px Georgia';ctx.fillText('ALMA DE CHILE',800,460);
   // An illustration separates the brand from smaller label lines.
   ctx.fillStyle='#817765';ctx.beginPath();ctx.ellipse(800,900,230,170,0,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#322923';ctx.font='bold 80px Georgia';ctx.fillText('GRAN RESERVA',800,1330);
   ctx.font='bold 62px Georgia';ctx.fillText('CABERNET SAUVIGNON',800,1500);
   ctx.font='54px Georgia';ctx.fillText('2024',800,1650);ctx.fillText('MAULE VALLEY',800,1780);
   const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   const pair=await prepareLabelPhoto(new File([blob],'synthetic-wine-label.png',{type:'image/png'}));
   const dimensions=async source=>{const i=new Image();i.src=source;await i.decode();return [i.naturalWidth,i.naturalHeight]};
   const lazy=await prepareLabelInput(pair.ocrSource,false);
   const full=await prepareLabelImages(pair.ocrSource,false);
   if(lazy.primary!==full.primary||lazy.getRetry()!==full.retry||lazy.getRetry()!==full.retry)throw Error('Lazy retry must be equivalent and memoized');
   const center=await prepareLabelImages(pair.ocrSource,true);
   const custom=await prepareLabelImages(pair.ocrSource,{left:20,right:25,top:10,bottom:15});
   const tiny=document.createElement("canvas");tiny.width=170;tiny.height=340;tiny.getContext("2d").drawImage(canvas,0,0,170,340);
   const small=await prepareLabelImages(tiny.toDataURL("image/png"));
   const footer=await prepareLabelImages(pair.ocrSource,{left:15,right:15,top:78,bottom:0});
   return {footer:await dimensions(footer.primary),small:await dimensions(small.primary),compact:await dimensions(pair.photo),high:await dimensions(pair.ocrSource),full:await dimensions(full.primary),center:await dimensions(center.primary),retry:await dimensions(center.retry),custom:await dimensions(custom.primary),customRetry:await dimensions(custom.retry),fullRetry:await dimensions(full.retry),primary:center.primary,enhanced:center.retry,storedLength:pair.photo.length};
  });
  assert(Math.max(...result.compact)<=800);
  assert.deepEqual(result.small,[542,1052]);
  // Narrow vertical band remains bounded even after the small-region upscale.
  assert(result.footer[0]<=2032&&result.footer[1]<=2032&&result.footer[1]<result.full[1]/2);
  assert.equal(Math.max(...result.high),2000);
  assert.deepEqual(result.full,[result.high[0]+32,result.high[1]+32]);
  assert.deepEqual(result.center,[Math.round(result.high[0]*0.6)+32,result.high[1]+32]);
  assert.deepEqual(result.center,result.retry);
  assert.deepEqual(result.custom,[Math.round(result.high[0]*0.55)+32,Math.round(result.high[1]*0.75)+32]);
  assert.deepEqual(result.custom,result.customRetry);
  assert.deepEqual(result.fullRetry,[Math.round(result.high[0]*0.8)+32,result.high[1]+32]);assert(result.storedLength<=360000);
  const ocr=await page.evaluate(async ({primary,enhanced})=>{
   const {readLabel}=await import('/src/lib/labelOcr.ts');
   const Native=window.Worker,calls=[];let terminated=0;
   try {
    window.Worker=class {
     terminate(){terminated++}
     postMessage(packet){
      queueMicrotask(()=>{
       let data={};
       if(packet.action==='recognize'){
        calls.push(packet.payload.options.tessedit_pageseg_mode);
        data=calls.length===1?{text:'garbled',confidence:25}:{text:'CABERNET SAUVIGNON 2024',confidence:92};
       }
       this.onmessage?.({data:{...packet,status:'resolve',data}});
      });
     }
    };
    const text=await readLabel(primary,()=>{},'eng',enhanced).promise;
    const focused=await readLabel(primary,()=>{},'eng',enhanced,'front','block').promise;
    return {text,calls,terminated,focused};
   }finally{window.Worker=Native}
  },result);
  assert.deepEqual(ocr,{text:'CABERNET SAUVIGNON 2024',calls:['11','6','6','11'],terminated:2,focused:'CABERNET SAUVIGNON 2024'});
  // Run the actual engine on a realistic, spaced wine-label layout rather
  // than using only a large plain-text synthetic whisky image.
  const actual=await page.evaluate(async ({primary,enhanced})=>{
   const {readLabel}=await import('/src/lib/labelOcr.ts');
   return readLabel(primary,()=>{},'eng',enhanced).promise;
  },result);
  assert.match(actual,/CABERNET/i);
  assert.match(actual,/SAUVIGNON/i);
  assert.match(actual,/2024/);
  console.log('High-resolution transient OCR source, center crop, confidence fallback and real synthetic wine label OCR PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
