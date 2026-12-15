const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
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
 const heading=async name=>until(async()=>await evaluate('document.querySelector("h1")?.textContent.trim()')===name,'heading '+name);
 return {evaluate,tap,heading,close:()=>ws.close()};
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
  // Actual Android system Back must navigate one screen at a time.
  adb('shell','input','keyevent','4');await cdp.heading('새로운 한 병');
  adb('shell','input','keyevent','4');await cdp.heading('나의 술장');
  await cdp.tap('술 추가');await cdp.heading('새로운 한 병');
  await cdp.tap('사진으로 술 찾기 · 영문 라벨');await cdp.heading('사진으로 술 찾기');
  // Inject a synthetic image into the WebView's file input. This exercises
  // Android WebView decode/registration/storage, not a physical camera exposure.
  await cdp.evaluate('(async()=>{const canvas=document.createElement("canvas");canvas.width=100;canvas.height=160;const ctx=canvas.getContext("2d");ctx.fillStyle="#8d5e2c";ctx.fillRect(0,0,100,160);const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));const input=document.querySelector("input[aria-label=\\"라벨 사진 파일\\"]");const data=new DataTransfer();data.items.add(new File([blob],"emulator-fixture.png",{type:"image/png"}));input.files=data.files;input.dispatchEvent(new Event("change",{bubbles:true}));return true;})()');
  const photo=await until(()=>cdp.evaluate('document.querySelector(".scan-photo")?.getAttribute("src")'),'Android image preview');
  assert(photo.startsWith('data:image/jpeg;base64,'));
  await cdp.tap('직접 입력으로 진행');await cdp.heading('제품 확인');
  const name='Android 에뮬레이터 등록 테스트';
  for(const [label,value] of [['제품명',name],['도수 (%)','40'],['용량 (ml)','700']]){
   await cdp.evaluate('(()=>{const label='+JSON.stringify(label)+',value='+JSON.stringify(value)+';const field=[...document.querySelectorAll("label")].find(el=>el.textContent.trim().startsWith(label)&&el.querySelector("input"));if(!field)throw Error("Field not found: "+label);const input=field.querySelector("input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,value);input.dispatchEvent(new Event("input",{bubbles:true}));return true;})()');
  }
  await cdp.tap('내 술장에 저장');await cdp.heading('나의 술장');
  const imageExpression='[...document.querySelectorAll("button.bottle-item")].find(b=>b.getAttribute("aria-label")==='+JSON.stringify(name)+')?.querySelector("img")?.getAttribute("src")';
  assert.equal(await until(()=>cdp.evaluate(imageExpression),'saved bottle photo'),photo);
  cdp.close();cdp=undefined;
  adb('shell','am','force-stop',PKG);
  // Same signed debug APK replacement, never uninstall or clear data.
  adb('install','-r',APK);
  launch();await foregroundApp();cdp=await openCdp();await cdp.heading('나의 술장');
  assert.equal(await until(()=>cdp.evaluate(imageExpression),'retained photo after reinstall'),photo);
  console.log('Android WebView photo registration, actual system Back, force-stop and same-version APK replacement PASS.');
  console.log('Physical S24 Ultra capture and owner-signed version upgrade remain separate device tests.');
 }finally{cdp?.close();try{adb('forward','--remove','tcp:9222');}catch{}}
})().catch(error=>{console.error(error);process.exit(1);});
