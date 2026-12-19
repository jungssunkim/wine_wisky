const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:5173');
 const result=await page.evaluate(async()=>{
  const {readSmartLabel}=await import('/src/lib/smartLabelOcr.ts');
  const Native=window.Worker,old=window.Capacitor;
  const output='ALMA DE CHILE\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY';
  const calls=[];
  let workers=0;
  window.Worker=class{
   constructor(){workers++}
   terminate(){}
   postMessage(packet){queueMicrotask(()=>this.onmessage?.({data:{...packet,status:'resolve',data:packet.action==='recognize'?{text:output,confidence:90}:{}}}))}
  };
  try{
   const source='data:image/jpeg;base64,AAAA';
   window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:()=>true,nativePromise:async(p,m,args)=>{calls.push([p,m,args.language]);return {text:output}}};
   const goodJob=readSmartLabel(source,source,()=>{},'spa');
   const good=await goodJob.promise;
   const nativeReport=goodJob.getReport();
   const nativeOnly=workers===0;
   let lazyCalls=0;
   const lazyJob=readSmartLabel(source,()=>{lazyCalls++;return source},()=>{},'eng');
   await lazyJob.promise;
   const lazySkipped=lazyCalls===0;
   calls.pop();
   window.Capacitor.nativePromise=async()=>({text:"13.5% vol\n750 ml"});
   const rear=await readSmartLabel(source,source,()=>{},"eng",true,"back").promise;
   const rearNativeOnly=workers===0;
   let partialCalls=0;
   window.Capacitor.nativePromise=async()=>({text:++partialCalls===1?"ALMA DE CHILE\nCABERNET SAUVIGNON":output});
   const partial=await readSmartLabel(source,"data:image/png;base64,AAAA",()=>{},"eng").promise;
   let splitCalls=0;
   window.Capacitor.nativePromise=async()=>({text:++splitCalls===1?'ALMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGNO':'LMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGN\n2024\nMAULE VALLEY'});
   const split=await readSmartLabel(source,'data:image/png;base64,AAAA',()=>{},'eng').promise;
   const {extractLabelFields}=await import('/src/lib/labelFields.ts');
   const splitFields=extractLabelFields(split);
   window.Capacitor.nativePromise=async()=>({text:'??'});
   const weak=await readSmartLabel(source,source,()=>{},'eng').promise;
   let retryCalls=0;
   window.Capacitor.nativePromise=async()=>({text:++retryCalls===1?'??':output});
   const enhanced=await readSmartLabel(source,'data:image/png;base64,AAAA',()=>{},'eng').promise;
   window.Capacitor.nativePromise=async()=>{throw Error('unavailable')};
   const failJob=readSmartLabel(source,source,()=>{},'eng');
   const failed=await failJob.promise;
   const failReport=failJob.getReport();
   window.Capacitor.nativePromise=()=>new Promise(()=>{});
   const canceled=readSmartLabel(source,source,()=>{},'eng');
   const outcome=canceled.promise.then(()=>false,()=>true);
   canceled.cancel();
   const cancelOk=await outcome;
   return {good,nativeOnly,lazySkipped,nativeReport,failReport,rear,rearNativeOnly,partial,partialCalls,splitCalls,splitFields,weak,enhanced,retryCalls,failed,calls,workers,cancelOk};
  }finally{window.Worker=Native;window.Capacitor=old}
 });
 assert.equal(result.nativeReport.engine,'ML Kit');assert.equal(result.nativeReport.nativeAttempts,1);assert.equal(result.nativeReport.webAttempted,false);assert.equal(result.nativeReport.nativeStatus,'ok');
 assert.equal(result.failReport.engine,'Tesseract');assert.equal(result.failReport.nativeStatus,'error');assert.equal(result.failReport.webAttempted,true);assert(result.failReport.elapsedMs>=0);
 assert(result.lazySkipped,'Adequate native result must skip contrast image generation');
 assert(result.nativeOnly);assert(result.rearNativeOnly);assert.equal(result.rear,"13.5% vol\n750 ml");assert.equal(result.partial,result.good);assert.equal(result.partialCalls,2);assert.equal(result.splitCalls,2);assert.equal(result.splitFields.name,'Alma De Chile Gran Reserva Cabernet Sauvignon');assert.equal(result.splitFields.vintage,2024);assert.equal(result.splitFields.region,'Maule Valley');assert.equal(result.good,result.weak);assert.equal(result.good,result.failed);
 assert.equal(result.enhanced,result.good);assert.equal(result.retryCalls,2);
 assert(!/CABERNET SAUVIGNON\\nCABERNET SAUVIGNON/.test(result.partial),'Repeated OCR evidence must be deduplicated');
 assert(!/2024\\n2024/.test(result.partial),'Repeated vintage evidence must be deduplicated');
 assert.deepEqual(result.calls,[['LabelText','recognize','spa']]);assert.equal(result.workers,2);assert(result.cancelOk);
 console.log('Smart label native preference, weak-result fallback, native failure and cancellation PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
