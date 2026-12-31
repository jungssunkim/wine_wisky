const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  const r=await page.evaluate(async()=>{
   const {supportsScript}=await import('/src/lib/labelScript.ts');
   const {readSmartLabel}=await import('/src/lib/smartLabelOcr.ts');
   const {extractLabelFields}=await import('/src/lib/labelFields.ts');
   const old=window.Capacitor,Worker=window.Worker;
   const source='data:image/jpeg;base64,AAAA';
   const calls=[];let workers=0;
   window.Worker=class{
    constructor(){workers++}
    terminate(){}
    postMessage(p){queueMicrotask(()=>this.onmessage?.({data:{...p,status:'resolve',data:p.action==='recognize'?{text:'ALMA DE CHILE\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY',confidence:90}:{}}}))}
   };
   try {
    window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:()=>true,nativePromise:async(p,m,args)=>{
     calls.push(args.language);
     return {text:args.language==='kor'?'전통 막걸리 우리쌀 발효주\n알코올 6% vol\n750 ml':'??'};
    }};
    const job=readSmartLabel(source,source,()=>{},'auto');
    const korean=await job.promise;
    const koreanReport=job.getReport(),koreanCalls=calls.splice(0);
    window.Capacitor.nativePromise=async(p,m,args)=>{calls.push(args.language);return {text:'ALMA DE CHILE\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY'}};
    const latinJob=readSmartLabel(source,source,()=>{},'auto');await latinJob.promise;
    const latinReport=latinJob.getReport(),latinCalls=calls.splice(0);
    window.Capacitor.nativePromise=async(p,m,args)=>{calls.push(args.language);return {text:args.language==='jpn'?'純米大吟醸 特別仕込み 日本酒\nアルコール 15% vol\n720 ml':'??'}};
    const japaneseJob=readSmartLabel(source,source,()=>{},'auto');const japanese=await japaneseJob.promise;
    const japaneseReport=japaneseJob.getReport(),japaneseCalls=calls.splice(0);
    window.Capacitor.nativePromise=async(p,m,args)=>{calls.push(args.language);return {text:args.language==='chi_sim'?'贵州白酒 传统酿造 优质粮食酒\n酒精度 52% vol\n500 ml':'??'}};
    const chineseJob=readSmartLabel(source,source,()=>{},'auto');const chinese=await chineseJob.promise;
    const chineseReport=chineseJob.getReport(),chineseCalls=calls.splice(0);
    window.Capacitor.nativePromise=async(p,m,args)=>{calls.push(args.language);if(args.language==='eng'||args.language==='kor')throw Error('model unavailable');return {text:args.language==='jpn'?'純米大吟醸 特別仕込み 日本酒\nアルコール 15% vol\n720 ml':'??'}};
    const isolatedJob=readSmartLabel(source,source,()=>{},'auto');const isolated=await isolatedJob.promise;
    const isolatedReport=isolatedJob.getReport(),isolatedCalls=calls.splice(0);
    return {isolated:extractLabelFields(isolated),isolatedReport,isolatedCalls,korean:extractLabelFields(korean),japanese:extractLabelFields(japanese),chinese:extractLabelFields(chinese),koreanReport,latinReport,japaneseReport,chineseReport,koreanCalls,latinCalls,japaneseCalls,chineseCalls,workers,wrongScript:supportsScript('ALMA DE CHILE','kor'),hanAmbiguous:supportsScript('純米大吟醸','jpn')};
   }finally{window.Capacitor=old;window.Worker=Worker}
  });
  assert.equal(r.korean.category,'makgeolli');assert.equal(r.korean.abv,6);
  assert.equal(r.japanese.category,'sake');assert.equal(r.japanese.abv,15);
  assert.equal(r.chinese.category,'baijiu');assert.equal(r.chinese.abv,52);
  assert.deepEqual(r.koreanCalls,['eng','kor']);assert.deepEqual(r.latinCalls,['eng']);
  assert.deepEqual(r.japaneseCalls,['eng','kor','jpn']);assert.deepEqual(r.chineseCalls,['eng','kor','jpn','chi_sim']);
  assert.equal(r.koreanReport.selectedModel,'kor');assert.equal(r.latinReport.selectedModel,'eng');
  assert.equal(r.japaneseReport.selectedModel,'jpn');assert.equal(r.chineseReport.selectedModel,'chi_sim');
  assert.equal(r.isolated.category,'sake');assert.equal(r.isolated.abv,15);
  assert.deepEqual(r.isolatedCalls,['eng','kor','jpn']);assert.deepEqual(r.isolatedReport.failedModels,['eng','kor']);assert.equal(r.isolatedReport.selectedModel,'jpn');assert.equal(r.isolatedReport.engine,'ML Kit');
  assert.equal(r.workers,0);assert.equal(r.wrongScript,false);assert.equal(r.hanAmbiguous,true);
  console.log('Bounded automatic OCR model selection, explicit script evidence, Latin fast path and CJK extraction PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
