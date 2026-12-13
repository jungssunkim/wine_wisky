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
  console.log('Native Android camera and gallery bridge priority PASS');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
