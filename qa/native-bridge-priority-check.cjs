const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  const result=await page.evaluate(async()=>{
   const calls=[];
   window.Capacitor={
    getPlatform:()=> 'android',
    Plugins:{Camera:{},Filesystem:{},Share:{}},
    // Broken plugin shim from an older Android shell: it exposes no getPhoto.
    registerPlugin:()=>({}),
    nativePromise:async(name,method,args)=>{
     calls.push({name,method,source:args.source});
     throw new Error('User cancelled camera');
    }
   };
   const {nativePhoto}=await import('/src/lib/nativeBridge.ts');
   const camera=await nativePhoto('CAMERA');
   const gallery=await nativePhoto('PHOTOS');
   return {camera:camera??null,gallery:gallery??null,calls};
  });
  assert.deepEqual(result,{camera:null,gallery:null,calls:[
   {name:'Camera',method:'getPhoto',source:'CAMERA'},
   {name:'Camera',method:'getPhoto',source:'PHOTOS'}
  ]},'Real nativePromise must be used instead of incomplete registerPlugin shim');
  // A stale proxy can expose getPhoto yet fail on every invocation.
  // The live Android nativePromise must win even when that proxy looks callable.
  const callable=await page.evaluate(async()=>{
   const calls=[];
   window.Capacitor={
    getPlatform:()=> 'android',
    Plugins:{Camera:{getPhoto:async()=>{throw Error('Stale camera proxy invoked');}}},
    nativePromise:async(name,method,args)=>{
     calls.push({name,method,source:args.source});
     throw Error('User cancelled camera');
    }
   };
   const {nativePhoto}=await import('/src/lib/nativeBridge.ts');
   return {photo:(await nativePhoto('CAMERA'))??null,calls};
  });
  assert.deepEqual(callable,{photo:null,calls:[{name:'Camera',method:'getPhoto',source:'CAMERA'}]},'Android must bypass a stale callable camera proxy');
  // A provider can mislabel an HTML/error payload as image/png. Never register it.
  const signature=await page.evaluate(async()=>{
   const originalFetch=window.fetch;
   window.Capacitor={
    getPlatform:()=> 'android',
    nativePromise:async()=>({webPath:location.origin+'/camera-image',format:'png'})
   };
   const makeResponse=bytes=>new Response(new Uint8Array(bytes),{
    status:200,headers:{'content-type':'image/png','content-length':String(bytes.length)}
   });
   const {nativePhoto}=await import('/src/lib/nativeBridge.ts');
   const invalid=[60,104,116,109,108,62,0,0,0,0,0,0];
   const valid=[137,80,78,71,13,10,26,10,0,0,0,0];
   try{
    window.fetch=async()=>makeResponse(invalid);
    let rejected=false;
    try{await nativePhoto('PHOTOS');}catch(e){rejected=/손상되었거나/.test(String(e));}
    window.fetch=async()=>makeResponse(valid);
    const file=await nativePhoto('PHOTOS');
    return {rejected,valid:file?.type==='image/png'&&file?.size===valid.length};
   }finally{window.fetch=originalFetch;}
  });
  assert.deepEqual(signature,{rejected:true,valid:true},'Android provider bytes must match their declared image format');
  console.log('Native Android camera and gallery bridge priority PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
