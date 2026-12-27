const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {cases,stressCases,renderLabel}=require('./ocr-fixtures.cjs');
const PKG='com.jungssunkim.whiskycabinet';
const APK='artifacts/cabinet-debug.apk';
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function adb(...args){return execFileSync('adb',args,{encoding:'utf8',timeout:30000,maxBuffer:8*1024*1024}).trim();}
async function until(fn,label,timeout=30000){
 const end=Date.now()+timeout;let last;
 do{
  try{const value=await fn();if(value)return value;}catch(error){last=error;}
  await wait(400);
 }while(Date.now()<end);
 throw new Error('Timed out: '+label+(last?' ('+last.message+')':''));
}
function launch(){adb('shell','am','start','-W','-n',PKG+'/.MainActivity');}
function focus(){
 const activities=adb('shell','dumpsys','activity','activities');
 const lines=activities.split('\n').filter(l=>/topResumedActivity|mResumedActivity:/.test(l));
 for(const line of lines){const m=line.match(/\bu\d+\s+([\w.]+\/[^\s}]+)/);if(m)return {component:m[1],activities};}
 const windows=adb('shell','dumpsys','window','windows');
 const line=windows.split('\n').find(l=>l.includes('mCurrentFocus='));
 const m=line?.match(/([\w.]+\/[^\s}]+)/);
 return m?{component:m[1],activities}:undefined;
}
async function foregroundApp(){return until(()=>{const state=focus();return state?.component.startsWith(PKG+'/')&&state;},'app returns to foreground');}
async function externalActivity(label){
 return until(()=>{const state=focus();return state&&!state.component.startsWith(PKG+'/')&&state;},label+' launches Android activity');
}
async function openCdp(){
 const target=await until(async()=>{
  const pid=adb('shell','pidof',PKG).split(/\s+/)[0];
  if(!/^\d+$/.test(pid))return false;
  adb('forward','tcp:9222','localabstract:webview_devtools_remote_'+pid);
  const res=await fetch('http://127.0.0.1:9222/json/list',{signal:AbortSignal.timeout(2500)});
  if(!res.ok)return false;
  return (await res.json()).find(x=>x.type==='page'&&x.webSocketDebuggerUrl&&x.url.startsWith('https://localhost'));
 },'debug WebView DevTools target',60000);
 const url=new URL(target.webSocketDebuggerUrl);url.host='127.0.0.1:9222';
 const ws=new WebSocket(url);
 await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(new Error('WebView socket did not open')),10000);
  ws.addEventListener('open',()=>{clearTimeout(timer);resolve();},{once:true});
  ws.addEventListener('error',()=>{clearTimeout(timer);reject(new Error('WebView socket failed'));},{once:true});
 });
 let next=0;const pending=new Map();
 ws.addEventListener('message',event=>{
  const msg=JSON.parse(event.data);const job=pending.get(msg.id);if(!job)return;
  clearTimeout(job.timer);pending.delete(msg.id);
  if(msg.error)job.reject(new Error(msg.error.message));else job.resolve(msg.result);
 });
 const call=(method,params={},timeoutMs=12000)=>new Promise((resolve,reject)=>{
  const id=++next;
  const timer=setTimeout(()=>{pending.delete(id);reject(new Error('CDP timeout: '+method));},timeoutMs);
  pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
 });
 const evaluate=async (expression,timeoutMs)=>{
  const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},timeoutMs);
  if(result.exceptionDetails)throw new Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);
  return result.result?.value;
 };
 const tap=async name=>{
  const point=await evaluate('(async()=>{const label='+JSON.stringify(name)+';const el=[...document.querySelectorAll("button")].find(e=>e.getAttribute("aria-label")===label||e.textContent.trim()===label);if(!el||el.disabled)throw Error("Missing or disabled button: "+label);el.scrollIntoView({block:"center",behavior:"instant"});await new Promise(requestAnimationFrame);const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 // Direct overlay inputs must launch from a real trusted touch, not from
 // programmatic input.click() or a Capacitor Camera retry.
 const tapFileInput=async name=>{
  const point=await evaluate('(async()=>{const label='+JSON.stringify(name)+';const el=[...document.querySelectorAll("input[type=file]")].find(e=>e.getAttribute("aria-label")===label);if(!el||el.disabled)throw Error("Missing or disabled file input: "+label);el.scrollIntoView({block:"center",behavior:"instant"});await new Promise(requestAnimationFrame);const r=el.getBoundingClientRect();if(r.width<44||r.height<44)throw Error("File input touch target too small: "+label);const x=r.x+r.width/2,y=r.y+r.height/2;if(document.elementFromPoint(x,y)!==el)throw Error("File input is covered: "+label);return {x,y};})()');
  await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[point]});
  await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
 };
 const heading=async name=>until(async()=>await evaluate('document.querySelector("h1")?.textContent.trim()')===name,'heading '+name);
 return {evaluate,tap,tapFileInput,heading,close:()=>ws.close()};
}
(async()=>{
 let cdp;
 try{
  launch();await foregroundApp();cdp=await openCdp();await cdp.heading('나의 술장');
  const platform=await cdp.evaluate('window.Capacitor?.getPlatform?.()');assert.equal(platform,'android');
  // Verify the runtime plugin bridge, not just the packaged registry file.
  const runtime=await cdp.evaluate('({camera:!!window.Capacitor?.Plugins?.Camera,filesystem:!!window.Capacitor?.Plugins?.Filesystem,share:!!window.Capacitor?.Plugins?.Share})');
  assert.deepEqual(runtime,{camera:true,filesystem:true,share:true});
  console.log('Android WebView launched and all three native plugins are exposed.');
  const labelText=await cdp.evaluate("(async()=>{const c=document.createElement('canvas');c.width=1400;c.height=700;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#111';x.font='bold 70px serif';x.fillText('ALMA DE CHILE',60,120);x.fillText('CABERNET SAUVIGNON',60,270);x.fillText('2024',60,420);const result=await window.Capacitor.nativePromise('LabelText','recognize',{image:c.toDataURL('image/jpeg',0.95),language:'spa'});return result.text;})()",90000); 
  assert.match(labelText,/CABERNET/i);assert.match(labelText,/SAUVIGNON/i);assert.match(labelText,/2024/);
  console.log('Bundled on-device ML Kit wine label recognition PASS');
  const nativeResults=[];
  for(const fixture of [...cases,...stressCases]){
   const expression='(async()=>{const source=('+renderLabel.toString()+')('+JSON.stringify(fixture)+');const started=performance.now();const result=await window.Capacitor.nativePromise("LabelText","recognize",{image:source,language:"eng"});return {text:result.text,modelReused:result.modelReused,nativeElapsedMs:result.elapsedMs,elapsedMs:Math.round(performance.now()-started)};})()';
   const result=await cdp.evaluate(expression,90000);
   // Native raw text is checked separately from the web field extractor.
   // Ignore only whitespace and spacing before the percent symbol.
   const normalized=value=>value.normalize('NFKC').toUpperCase().replace(/\s+/g,' ').replace(/\s+%/g,'%').trim();
   const checks=(fixture.mustRead??[]).map(expected=>({expected,pass:normalized(result.text).includes(normalized(expected))}));
   nativeResults.push({id:fixture.id,degradation:fixture.degradation??'baseline',engine:'ML Kit',...result,checks});
   console.log('Native OCR benchmark '+fixture.id+': '+result.text.replace(/\s+/g,' ')+' ('+result.elapsedMs+'ms)');
  }
  fs.writeFileSync('android-smoke-report/native-ocr-benchmark.json',JSON.stringify({synthetic:true,cases:nativeResults},null,2));
  assert.equal(nativeResults[0].modelReused,true,'initial Latin warmup must be reused');
  assert(nativeResults.every(row=>row.modelReused===true),'sequential Latin passes must reuse one native model');
  assert(nativeResults.every(row=>Number.isFinite(row.nativeElapsedMs)&&row.nativeElapsedMs>=0));
  console.log('Native single-model reuse and inference timing PASS');
  assert.match(nativeResults[0].text,/CABERNET\s+SAUVIGNON/i);assert.match(nativeResults[0].text,/2024/);assert.match(nativeResults[0].text,/MAULE\s+VALLEY/i);
  assert.match(nativeResults[1].text,/13[.,]5\s*%/);assert.match(nativeResults[1].text,/750\s*ML/i);
  assert.match(nativeResults[2].text,/12\s+YEARS/i);assert.match(nativeResults[2].text,/43\s*%/);
  for(const row of nativeResults.slice(cases.length))assert(row.checks.every(check=>check.pass),'Native degraded fixture failed: '+JSON.stringify(row));
  console.log('Native OCR degraded synthetic label checks PASS');
  const cjkFixtures=[
   {model:'kor',lines:['전통 막걸리','알코올 6%','750 ml'],required:['막걸리','6%','750ML']},
   {model:'jpn',lines:['純米大吟醸','アルコール 15%','720 ml'],required:['純米大吟醸','15%','720ML']},
   {model:'chi_sim',lines:['贵州白酒','酒精度 52%','500 ml'],required:['白酒','52%','500ML']}
  ];
  const cjkResults=[];
  for(const fixture of cjkFixtures){
   const expression='(async()=>{const f='+JSON.stringify(fixture)+';const c=document.createElement("canvas");c.width=1400;c.height=900;const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.fillStyle="#161616";x.font="bold 96px sans-serif";f.lines.forEach((l,i)=>x.fillText(l,60,160+i*220,1280));const start=performance.now();const result=await window.Capacitor.nativePromise("LabelText","recognize",{image:c.toDataURL("image/jpeg",.95),language:f.model});return {text:result.text,elapsedMs:Math.round(performance.now()-start)};})()';
   const result=await cdp.evaluate(expression,90000);
   const normalize=s=>s.normalize('NFKC').toUpperCase().replace(/\s+/g,'');
   const checks=fixture.required.map(expected=>({expected,pass:normalize(result.text).includes(normalize(expected))}));
   cjkResults.push({model:fixture.model,...result,checks});
   console.log('Native multilingual OCR '+fixture.model+': '+checks.filter(c=>c.pass).length+'/'+checks.length);
  }
  fs.writeFileSync('android-smoke-report/native-ocr-multilingual.json',JSON.stringify({synthetic:true,cases:cjkResults},null,2));
  for(const row of cjkResults)assert(row.checks.every(check=>check.pass),'Native multilingual OCR failed: '+JSON.stringify(row));
  console.log('Bundled Korean/Japanese/Chinese OCR actual model checks PASS');
  await cdp.tap('술 추가');await cdp.heading('새로운 한 병');
  await cdp.tap('사진으로 술 찾기 · 영문 라벨');await cdp.heading('사진으로 술 찾기');
  const cameraIntent=adb('shell','cmd','package','resolve-activity','--brief','-a','android.media.action.IMAGE_CAPTURE');
  assert.match(cameraIntent,/[\w.]+\/[^\s]+/,'Emulator must have an image capture handler');
  await cdp.tap('라벨 촬영');
  const camera=await externalActivity('Camera');
  assert(/camera|resolveractivity|chooseractivity/i.test(camera.component)||camera.activities.includes('android.media.action.IMAGE_CAPTURE'),'Unexpected camera activity: '+camera.component);
  adb('shell','input','keyevent','4');await foregroundApp();await cdp.heading('사진으로 술 찾기');
  console.log('Android camera intent opened and cancelled: '+camera.component);
  await cdp.tap('라벨 사진 선택');
  const gallery=await externalActivity('Gallery');
  assert(/documentsui|photopicker|media|resolveractivity|chooseractivity|gallery/i.test(gallery.component)||/android\.intent\.action\.(GET_CONTENT|OPEN_DOCUMENT|PICK_IMAGES)/.test(gallery.activities),'Unexpected gallery activity: '+gallery.component);
  adb('shell','input','keyevent','4');await foregroundApp();await cdp.heading('사진으로 술 찾기');
  assert.equal(await cdp.evaluate('!!document.querySelector(".form-error")'),false);
  console.log('Android gallery intent opened and cancelled: '+gallery.component);
  // Independently exercise the fallback added to the visible Android UI,
  // even if a JS Camera bridge is unavailable or its synthetic click fails.
  await cdp.tapFileInput('앞면 기본 카메라 촬영');
  const directCamera=await externalActivity('Direct camera input');
  assert(/camera|resolveractivity|chooseractivity/i.test(directCamera.component)||directCamera.activities.includes('android.media.action.IMAGE_CAPTURE'),'Unexpected direct camera activity: '+directCamera.component);
  adb('shell','input','keyevent','4');await foregroundApp();await cdp.heading('사진으로 술 찾기');
  await cdp.tapFileInput('앞면 기본 갤러리 선택');
  const directGallery=await externalActivity('Direct gallery input');
  assert(/documentsui|photopicker|media|resolveractivity|chooseractivity|gallery/i.test(directGallery.component)||/android\.intent\.action\.(GET_CONTENT|OPEN_DOCUMENT|PICK_IMAGES)/.test(directGallery.activities),'Unexpected direct gallery activity: '+directGallery.component);
  adb('shell','input','keyevent','4');await foregroundApp();await cdp.heading('사진으로 술 찾기');
  assert.equal(await cdp.evaluate('!!document.querySelector(".form-error")'),false);
  console.log('Android direct camera and gallery inputs opened native activities and cancelled PASS');

  // Actual Android system Back must navigate one screen at a time.
  adb('shell','input','keyevent','4');await cdp.heading('새로운 한 병');
  adb('shell','input','keyevent','4');await cdp.heading('나의 술장');
  await cdp.tap('술 추가');await cdp.heading('새로운 한 병');
  await cdp.tap('사진으로 술 찾기 · 영문 라벨');await cdp.heading('사진으로 술 찾기');
  // Exercise the actual UI OCR flow, not merely manual registration.
  const inject='(async()=>{const source=('+renderLabel.toString()+')('+JSON.stringify(cases[0])+');const blob=await (await fetch(source)).blob();const input=document.querySelector(\'input[aria-label="앞면 기본 갤러리 선택"]\');const data=new DataTransfer();data.items.add(new File([blob],"wine-front.jpg",{type:"image/jpeg"}));input.files=data.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()';
  await cdp.evaluate(inject);
  const photo=await until(()=>cdp.evaluate('document.querySelector(".scan-photo")?.getAttribute("src")'),'Android image preview');
  assert(photo.startsWith('data:image/jpeg;base64,'));
  await until(()=>cdp.evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="영문 라벨 읽기"&&!b.disabled)'),'OCR button enabled');
  // Supplement the front with a real rear-label image through the UI.
  // Do not fill ABV/volume manually: OCR must provide both values.
  await cdp.evaluate('document.querySelector(".scan-back-label summary").click()');
  const rearInject='(async()=>{const source=('+renderLabel.toString()+')('+JSON.stringify(cases[1])+');const blob=await (await fetch(source)).blob();const input=document.querySelector(\'input[aria-label="뒷면 기본 갤러리 선택"]\');const data=new DataTransfer();data.items.add(new File([blob],"wine-back.jpg",{type:"image/jpeg"}));input.files=data.files;input.dispatchEvent(new Event("change",{bubbles:true}));})()';
  await cdp.evaluate(rearInject);
  await until(()=>cdp.evaluate('!!document.querySelector(".scan-back-photo") && [...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="뒷면 라벨 읽기"&&!b.disabled)'),'rear photo and OCR button');
  await cdp.tap('앞면·뒷면 함께 읽기');
  await until(()=>cdp.evaluate('!!document.querySelector(".scan-extracted") && [...document.querySelectorAll(".scan-extracted dd")].some(e=>e.textContent.trim()==="13.5%") && [...document.querySelectorAll(".scan-extracted dd")].some(e=>e.textContent.trim()==="750 ml")'),'paired OCR extracted ABV and volume',240000);
  assert.equal(await cdp.evaluate('document.querySelector(".scan-photo").getAttribute("src")'),photo);
  await cdp.tap('추출 정보로 자동 입력');await cdp.heading('제품 확인');
  const readField=label=>cdp.evaluate('(()=>{const field=[...document.querySelectorAll("label")].find(el=>el.textContent.trim().startsWith('+JSON.stringify(label)+')&&el.querySelector("input"));return field?.querySelector("input")?.value})()');
  const name=await readField('제품명');
  assert.match(name,/Alma.*Chile/i);assert.match(name,/Cabernet Sauvignon/i);
  assert.equal(await readField('포도 품종'),'Cabernet Sauvignon');assert.equal(await readField('빈티지 (연도)'),'2024');
  assert.equal(await readField('원산지'),'Chile');assert.equal(await readField('지역'),'Maule Valley');
  assert.equal(await readField('도수 (%)'),'13.5');assert.equal(await readField('용량 (ml)'),'750');
  console.log('Native APK UI paired front/rear OCR to all structured registration fields PASS');
  await cdp.tap('내 술장에 저장');await cdp.heading('나의 술장');
  const imageExpression='[...document.querySelectorAll("button.bottle-item")].find(b=>b.getAttribute("aria-label")==='+JSON.stringify(name)+')?.querySelector("img")?.getAttribute("src")';
  assert.equal(await until(()=>cdp.evaluate(imageExpression),'saved bottle photo'),photo);
  // Inspect persisted format within the actual Android WebView, not a web mock.
  // Return only booleans; the generated photo bytes remain inside the emulator.
  const splitExpression='(async()=>{const name='+JSON.stringify(name)+';'+
   'const read=async(dbName,storeName,key)=>{const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(dbName,1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{return await new Promise((resolve,reject)=>{const tx=db.transaction(storeName,"readonly"),r=tx.objectStore(storeName).get(key);tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);});}finally{db.close();}};'+
   'const current=await read("cabinet-native-v2","snapshots","current");const b=current?.bottles?.find(x=>x.name===name);const ref=current?.photos?.find(x=>x.bottleId===b?.id&&x.field==="bottleImageUrl");if(!ref)return {version:current?.version,linked:false};'+
   'const blob=await read("cabinet-photo-v1","photos",ref.photoId);const encoded=await new Promise((resolve,reject)=>{const f=new FileReader();f.onload=()=>resolve(f.result);f.onerror=()=>reject(f.error);f.readAsDataURL(blob);});const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(encoded))),n=>n.toString(16).padStart(2,"0")).join("");'+
   'return {version:current.version,linked:!!ref,inlineAbsent:!b.bottleImageUrl&&!b.originalBottleImageUrl,hasBytes:blob instanceof Blob&&blob.size>0,digestVerified:hash===ref.digest,previewMatches:encoded===('+imageExpression+')};})()';
  const splitExpected={version:2,linked:true,inlineAbsent:true,hasBytes:true,digestVerified:true,previewMatches:true};
  assert.deepEqual(await cdp.evaluate(splitExpression),splitExpected);
  console.log('Android WebView independent photo blob and reference digest PASS');
  cdp.close();cdp=undefined;
  adb('shell','am','force-stop',PKG);
  // Same signed debug APK replacement, never uninstall or clear data.
  adb('install','-r',APK);
  launch();await foregroundApp();cdp=await openCdp();await cdp.heading('나의 술장');
  assert.equal(await until(()=>cdp.evaluate(imageExpression),'retained photo after reinstall'),photo);
  assert.deepEqual(await cdp.evaluate(splitExpression),splitExpected);
  console.log('Android WebView photo registration, actual system Back, force-stop and same-version APK replacement PASS.');
  // Exercise the actual WebView lock, verified orphan preview and explicit
  // cleanup UI on synthetic bytes. Never touch a physical user's collection.
  const seedUnused=async()=>{
   if(!navigator.locks?.request)throw Error("Android WebView lacks Web Locks");
   const canvas=document.createElement("canvas");canvas.width=24;canvas.height=24;
   const ctx=canvas.getContext("2d");ctx.fillStyle="#e47c19";ctx.fillRect(0,0,24,24);
   const url=canvas.toDataURL("image/png");
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(url))),v=>v.toString(16).padStart(2,"0")).join("");
   const h=digest.slice(0,32),id=h.slice(0,8)+"-"+h.slice(8,12)+"-4"+h.slice(13,16)+"-"+((parseInt(h[16],16)&3)|8).toString(16)+h.slice(17,20)+"-"+h.slice(20);
   const blob=await (await fetch(url)).blob();
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-photo-v1",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   try{await new Promise((resolve,reject)=>{const tx=db.transaction("photos","readwrite");tx.objectStore("photos").add(blob,id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});}finally{db.close();}
   return id;
  };
  const unusedId=await cdp.evaluate('('+seedUnused.toString()+')()');
  await cdp.tap('백업·복원');await cdp.heading('백업·복원');await cdp.tap('저장 상태 확인');
  await until(()=>cdp.evaluate('[...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="정리 가능한 사진 확인"&&!b.disabled)'),'photo cleanup available');
  await cdp.tap('정리 가능한 사진 확인');
  await until(()=>cdp.evaluate('document.body.innerText.includes("정리 후보 1장")'),'one orphan photo reviewed');
  await cdp.evaluate('([...document.querySelectorAll("label")].find(e=>e.textContent.includes("미참조 사진 정리에 동의"))?.querySelector("input")).click()');
  await cdp.tap('확인한 사진만 정리');
  await until(()=>cdp.evaluate('document.body.innerText.includes("1장의 미참조 사진을 정리했어요")'),'verified photo cleanup completed');
  const unusedMissing=await cdp.evaluate('(async()=>{const id='+JSON.stringify(unusedId)+';const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-photo-v1");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});try{return await new Promise((resolve,reject)=>{const tx=db.transaction("photos","readonly"),q=tx.objectStore("photos").getKey(id);tx.oncomplete=()=>resolve(q.result===undefined);tx.onerror=()=>reject(tx.error);});}finally{db.close();}})()');
  assert.equal(unusedMissing,true);
  await cdp.tap('술장으로 돌아가기');await cdp.heading('나의 술장');
  assert.deepEqual(await cdp.evaluate(splitExpression),splitExpected);
  console.log('Android WebView reviewed orphan cleanup, real locks and retained photo digest PASS');
  // Large export integration: isolated emulator only, after the photo/reinstall assertions.
  // Populate a synthetic legacy snapshot (real JPEG bytes, no actual user data).
  const seedLarge=async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("cabinet-native-v2",1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   try {
    const raw=await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readonly");const r=tx.objectStore("snapshots").get("current");tx.oncomplete=()=>resolve(r.result);tx.onerror=()=>reject(tx.error);});
    const base=raw.bottles[0];
    const canvas=document.createElement("canvas");canvas.width=420;canvas.height=420;
    const ctx=canvas.getContext("2d"),data=ctx.createImageData(420,420);
    let state=12345;
    for(let i=0;i<data.data.length;i+=4){
     state=(Math.imul(state,1664525)+1013904223)>>>0;
     data.data[i]=state>>>24;data.data[i+1]=state>>>16&255;data.data[i+2]=state>>>8&255;data.data[i+3]=255;
    }
    ctx.putImageData(data,0,0);
    let quality=.92,url=canvas.toDataURL("image/jpeg",quality);
    while(url.length>360000&&quality>.3){quality-=.05;url=canvas.toDataURL("image/jpeg",quality);}
    if(url.length>360000||url.length<20000)throw Error("Unexpected synthetic photo size");
    const count=Math.ceil(12*1024*1024/url.length);
    const bottles=Array.from({length:count},(_,i)=>({...base,id:"qa-export-"+i,name:"QA 백업 "+i,shortName:"QA 백업 "+i,bottleImageUrl:url,originalBottleImageUrl:undefined,
     purchaseHistory:[{id:"qa-price-"+i,date:"2026-12-01",price:100000,volumeMl:750,place:"테스트 🥃"}]}));
    await new Promise((resolve,reject)=>{const tx=db.transaction("snapshots","readwrite");tx.objectStore("snapshots").put({version:1,bottles},"current");tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(url))),v=>v.toString(16).padStart(2,"0")).join("");
    return {count,digest};
   }finally{db.close();}
  };
  const largeSeed=await cdp.evaluate('('+seedLarge.toString()+')()',90000);
  cdp.close();cdp=undefined;adb('shell','am','force-stop',PKG);
  launch();await foregroundApp();cdp=await openCdp();await cdp.heading('나의 술장');
  // Use the real Filesystem plugin for write/append/stat. Intercept only the
  // external chooser so CI can inspect the exact private cache file.
  await cdp.evaluate("(()=>{const cap=window.Capacitor,original=cap.nativePromise;cap.nativePromise=function(plugin,method,args){if(plugin==='Share'&&method==='share'){window.qaShareFile=args.files[0];return Promise.resolve({});}return original.call(cap,plugin,method,args);};})()");
  await cdp.tap('백업·복원');await cdp.heading('백업·복원');
  await cdp.tap('백업 파일 저장');
  const uri=await until(()=>cdp.evaluate('window.qaShareFile'),'large native backup staged for share',120000);
  const filename=uri.match(/\/([A-Za-z0-9._-]+\.json)$/)?.[1];assert(filename,'Expected native cache filename');
  const exported=execFileSync('adb',['exec-out','run-as',PKG,'cat','cache/'+filename],{maxBuffer:24*1024*1024,timeout:60000});
  assert(exported.length>10*1024*1024&&exported.length<=20*1024*1024,'Expected large portable JSON size');
  const restored=JSON.parse(exported.toString('utf8'));
  assert.equal(restored.version,2);assert.equal(restored.bottles.length,largeSeed.count);
  for(const b of restored.bottles){
   assert.equal(createHash('sha256').update(b.bottleImageUrl).digest('hex'),largeSeed.digest);
   assert.equal(b.purchaseHistory[0].place,'테스트 🥃');assert.equal(b.purchaseHistory[0].price,100000);
  }
  console.log('Android real Filesystem large backup write/append/stat and exact photo + purchase history bytes PASS',exported.length);
  console.log('Physical S24 Ultra capture and owner-signed version upgrade remain separate device tests.');
 }finally{cdp?.close();try{adb('forward','--remove','tcp:9222');}catch{}}
})().catch(error=>{console.error(error);process.exit(1);});
