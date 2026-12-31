const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  for(const [name,button,input] of [
   ['촬영 테스트 병','라벨 촬영','라벨 촬영 파일'],
   ['갤러리 테스트 병','라벨 사진 선택','라벨 사진 파일']
  ]) {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   const errors=[];page.on('pageerror',error=>errors.push(error.message));
   // Native Android detection happens during React render; inject before navigation.
   await page.addInitScript(() => { window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:(name)=>name==='Camera',registerPlugin:()=>({getPhoto:async()=>{throw Error('Camera unavailable')}})}; });
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
   // Reproduce an Android shell that exposes a broken Camera proxy.
   // Keep the native platform active through save and reload: Android uses IndexedDB.
   await page.getByRole('button',{name:'안드로이드 카메라로 다시 시도'}).click();
   await page.getByText('네이티브 촬영을 열지 못했어요. 위 라벨 촬영 또는 사진 선택 버튼으로 계속할 수 있어요.').waitFor();
   await page.getByRole('button',{name:'안드로이드 앨범으로 다시 시도'}).click();
   await page.getByText('네이티브 앨범을 열지 못했어요. 위 라벨 사진 선택 버튼으로 계속할 수 있어요.').waitFor();
   const chooserPromise=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:button,exact:true}).click();
   const chooser=await chooserPromise;
   assert.equal(await chooser.element().getAttribute('aria-label'),input);
   if(button==='라벨 촬영') {
    const accepted=(await chooser.element().getAttribute('accept')||'').split(',').map(value=>value.trim());
    assert(accepted.includes('image/*'),'Capacitor capture requires the image/* wildcard');
    assert(accepted.includes('.heic') && accepted.includes('.heif'),'Android picker must retain HEIC/HEIF extensions');
    assert.equal(await chooser.element().getAttribute('capture'),'environment');
   }
   await chooser.setFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
   await page.locator('.form-error').waitFor();
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=100;const ctx=c.getContext('2d');ctx.fillStyle='#aa7722';ctx.fillRect(0,0,80,100);return c.toDataURL('image/png').split(',')[1]});
   const mimeChecks=await page.evaluate(async base64=>{
    const {prepareBottlePhoto,supportedPhotoFile}=await import('/src/lib/bottlePhoto.ts');
    const bytes=Uint8Array.from(atob(base64),x=>x.charCodeAt(0));
    const unknown=new File([bytes],'from-camera',{type:''});
    return {
     photo:(await prepareBottlePhoto(unknown)).startsWith('data:image/jpeg;base64,'),
     generic:await supportedPhotoFile(new File([bytes],'from-provider',{type:'application/octet-stream'})),
     invalid:await supportedPhotoFile(new File(['fake image'],'fake.jpg',{type:''})),
     wrongMime:await supportedPhotoFile(new File([bytes],'bad.txt',{type:'text/plain'})),
     staleImageMime:await supportedPhotoFile(new File([bytes],'galaxy.jpg',{type:'image/jpeg'})),
     staleImageDecodes:(await prepareBottlePhoto(new File([bytes],'galaxy.jpg',{type:'image/jpeg'}))).startsWith('data:image/jpeg;base64,')
    };
   },png);
   assert.deepEqual(mimeChecks,{photo:true,generic:true,invalid:false,wrongMime:false,staleImageMime:true,staleImageDecodes:true});
   const retryPromise=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:button,exact:true}).click();
   await (await retryPromise).setFiles({name:'label.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.scan-photo').waitFor();
   // Rotate the selected label and verify that the rotated pixels, not the
   // original picker bytes, survive the photo-only registration roundtrip.
   const before = await page.locator('.scan-photo').evaluate(async img => {
     await img.decode(); return [img.naturalWidth,img.naturalHeight];
   });
   await page.getByRole('button',{name:'사진 90도 회전',exact:true}).click();
   await page.getByText('사진을 시계 방향으로 90도 회전했어요.').waitFor();
   const after = await page.locator('.scan-photo').evaluate(async img => {
     await img.decode(); return [img.naturalWidth,img.naturalHeight];
   });
   assert.deepEqual(after,[before[1],before[0]]);
   // A second rotation must still be usable and return to the original
   // dimensions; adaptive recompression keeps the photo within legacy limits.
   const onceSrc = await page.locator('.scan-photo').getAttribute('src');
   await page.getByRole('button',{name:'사진 90도 회전',exact:true}).click();
   await page.waitForFunction(previous => {
     const img = document.querySelector('.scan-photo');
     return img && img.getAttribute('src') !== previous && img.complete;
   }, onceSrc);
   const twice = await page.locator('.scan-photo').evaluate(async img => {
     await img.decode(); return [img.naturalWidth,img.naturalHeight];
   });
   assert.deepEqual(twice,before);
   // Counterclockwise rotation must reverse a clockwise turn without
   // dropping the selected photo or disabling the direct-registration path.
   await page.getByRole('button',{name:'사진 왼쪽 90도 회전',exact:true}).click();
   await page.getByText('사진을 반시계 방향으로 90도 회전했어요.').waitFor();
   const left = await page.locator('.scan-photo').evaluate(async img => {
     await img.decode(); return [img.naturalWidth,img.naturalHeight];
   });
   assert.deepEqual(left,[before[1],before[0]]);
   await page.getByRole('button',{name:'사진 90도 회전',exact:true}).click();
   await page.getByText('사진을 시계 방향으로 90도 회전했어요.').waitFor();
   const restored = await page.locator('.scan-photo').evaluate(async img => {
     await img.decode(); return [img.naturalWidth,img.naturalHeight];
   });
   assert.deepEqual(restored,before);

   assert((await page.locator('.scan-photo').getAttribute('src')).length<=360000);
   const image=await page.locator('.scan-photo').getAttribute('src');
   assert(image.startsWith('data:image/jpeg;base64,'));
   assert.equal(await page.locator('.form-error').count(),0);
   // Do not invoke OCR or a remote service: a valid photo alone is enough.
   await page.getByRole('button',{name:'직접 입력으로 진행',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill(name);
   await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).fill('40');
   await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).fill('700');
   await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
   await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
   await page.reload();
   await page.getByRole('button',{name,exact:true}).waitFor();
   const saved=await page.evaluate(async name=>{
    if(window.Capacitor?.getPlatform?.()!=='android') throw Error('Native platform was lost during registration');
    const {readNativeSnapshot}=await import('/src/lib/nativeStore.ts');
    const snapshot=await readNativeSnapshot();
    if(!snapshot)throw Error('Native IndexedDB snapshot missing');
    if(localStorage.getItem('wine-wisky:cabinet:v1')!==null)throw Error('Unexpected legacy web storage write');
    return snapshot.bottles.find(b=>b.name===name);
   },name);
   assert(saved,'Saved bottle must exist in the native snapshot');
   assert.equal(saved.bottleImageUrl,image);
   assert.equal(saved.volumeMl,700);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  // The ordinary manual editor must offer the same reliable fallback as OCR.
  // Reproduce a missing native Camera plugin, then register with the system picker.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:(name)=>name==='Camera',registerPlugin:()=>({getPhoto:async()=>{throw Error('Plugin not implemented')}})};});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('heading',{name:'내 술 직접 등록'}).waitFor();
   // The primary Android capture button now invokes the native plugin first.
   // A failed native invocation must leave the editor usable and reveal recovery.
   await page.getByRole('button',{name:'사진 촬영',exact:true}).click();
   await page.getByRole('alert').filter({hasText:/Plugin not implemented.*기본 사진 촬영 또는 사진 선택 버튼으로 다시 시도해 주세요/}).waitFor();
   await page.getByRole('button',{name:'사진 선택',exact:true}).click();
   await page.getByRole('alert').filter({hasText:/Plugin not implemented.*기본 사진 선택 버튼으로 다시 시도해 주세요/}).waitFor();
   // After a native gallery failure, tapping the primary button again must
   // open the system picker, not loop into the broken Camera bridge.
   const primaryRecoveryChooser=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:'사진 선택',exact:true}).click();
   const primaryRecovery=await primaryRecoveryChooser;
   assert.equal(await primaryRecovery.element().getAttribute('aria-label'),'술병 사진 파일');
   await primaryRecovery.setFiles({name:'broken.png',mimeType:'image/png',buffer:Buffer.from('invalid image')});
   await page.getByRole('alert').waitFor();
   // Exercise the recovery button itself, not only the always-visible picker.
   // The recovery control deliberately uses a visible native file input inside
   // a label, rather than a synthetic click on the hidden primary picker.
   // Playwright can select its file directly, just as Android's picker returns it.
   const recovery=page.getByRole('group',{name:'사진 불러오기 대체 방법'});
   const fallbackInput=recovery.locator('input[type="file"][aria-label="복구용 사진 파일 선택"]');
   await fallbackInput.waitFor({state:'attached'});
   assert.equal(await fallbackInput.getAttribute('accept')?.then(value=>value.includes('.heic')),true);
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).count(),1);
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=96;const x=c.getContext('2d');x.fillStyle='#ac7348';x.fillRect(0,0,64,96);return c.toDataURL('image/png').split(',')[1]});
   await fallbackInput.setInputFiles({name:'bottle.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.editor-preview img').waitFor();
   assert.equal(await page.getByRole('alert').count(),0,'Successful fallback must clear native plugin error');
   // The independent Android gallery input must also work after native failure.
   const direct=page.getByLabel('안드로이드 기본 갤러리 사진 선택',{exact:true});
   await direct.setInputFiles({name:'direct.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.waitForFunction(()=>{const input=document.querySelector('input[aria-label="안드로이드 기본 갤러리 사진 선택"]');return input && !input.disabled;});
   assert.equal(await page.getByRole('alert').count(),0);
   assert((await page.locator('.editor-preview img').getAttribute('src')).startsWith('data:image/jpeg;base64,'));
   // Manual registration must allow correcting camera orientation and undoing
   // the rotation without losing the selected photo.
   const originalDimensions=await page.locator('.editor-preview img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});
   await page.getByRole('button',{name:'술병 사진 오른쪽 90도 회전'}).click();
   await page.waitForFunction(dim=>{const img=document.querySelector('.editor-preview img');return img?.complete&&img.naturalWidth===dim[1]&&img.naturalHeight===dim[0]},originalDimensions);
   await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).click();
   const restoredDimensions=await page.locator('.editor-preview img').evaluate(async img=>{await img.decode();return [img.naturalWidth,img.naturalHeight]});
   assert.deepEqual(restoredDimensions,originalDimensions,'Undo must restore original orientation');
   await page.getByRole('button',{name:'술병 사진 왼쪽 90도 회전'}).click();
   await page.waitForFunction(dim=>{const img=document.querySelector('.editor-preview img');return img?.complete&&img.naturalWidth===dim[1]&&img.naturalHeight===dim[0]},originalDimensions);
   assert.equal(await page.locator('.form-error').count(),0);
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('수동 사진 테스트 병');
   await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).fill('40');
   await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).fill('700');
   await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
   await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
   await page.reload();
   await page.getByRole('button',{name:'수동 사진 테스트 병',exact:true}).waitFor();
   const saved=await page.evaluate(async()=>{const {readNativeSnapshot}=await import('/src/lib/nativeStore.ts');return (await readNativeSnapshot())?.bottles.find(b=>b.name==='수동 사진 테스트 병')});
   assert(saved?.bottleImageUrl?.startsWith('data:image/jpeg;base64,'),'Manual editor photo persisted to Android native store');
   assert.deepEqual(errors,[]);
   await page.close();
  }
  // Dropping a photo on the actual preview replaces it without losing the form.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('미리보기 드롭 병');
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=60;c.getContext('2d').fillRect(0,0,40,60);return c.toDataURL('image/png').split(',')[1]});
   const dropped=await page.locator('.editor-preview').evaluate((el,base64)=>{
    const bytes=Uint8Array.from(atob(base64),x=>x.charCodeAt(0));
    const file=new File([bytes],'bottle.png',{type:'image/png'});
    const event=new Event('drop',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'dataTransfer',{value:{files:[file]}});
    el.dispatchEvent(event);
    return event.defaultPrevented;
   },png);
   assert.equal(dropped,true,'Preview drop must prevent browser navigation');
   await page.locator('.editor-preview img').waitFor();
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),'미리보기 드롭 병');
   await page.close();
  }
  // A dropped file must never navigate the WebView away from an unsaved bottle.
  // Even a busy photo editor must cancel the browser's default drop behavior.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('저장 전 드롭 보호');
   const drop=await page.locator('.photo-drop-target').evaluate(target=>{
    const event=new Event('drop',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'dataTransfer',{value:{files:[]}});
    const dispatched=target.dispatchEvent(event);
    return {prevented:event.defaultPrevented,dispatched};
   });
   assert.deepEqual(drop,{prevented:true,dispatched:false});
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),'저장 전 드롭 보호');
   await page.close();
  }
  // Mixed desktop drops must choose an actual photo, not the first PDF/text attachment.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('혼합 파일 드롭 병');
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=60;c.getContext('2d').fillRect(0,0,40,60);return c.toDataURL('image/png').split(',')[1]});
   const result=await page.locator('.editor-preview').evaluate((el,base64)=>{
    const bytes=Uint8Array.from(atob(base64),x=>x.charCodeAt(0));
    const event=new Event('drop',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'dataTransfer',{value:{files:[
      new File(['not a photo'],'notes.txt',{type:'text/plain'}),
      new File([bytes],'bottle.png',{type:'image/png'})
    ]}});
    el.dispatchEvent(event);
    return event.defaultPrevented;
   },png);
   assert.equal(result,true,'Mixed drop must prevent navigation');
   await page.locator('.editor-preview img').waitFor();
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),'혼합 파일 드롭 병');
   assert.equal(await page.locator('.form-error').count(),0);
   await page.close();
  }
  // The bottle preview itself is an accessible gallery replacement target.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('미리보기 교체 병');
   const preview=page.getByRole('button',{name:'술병 사진 미리보기 · 눌러서 사진 선택'});
   assert.equal(await preview.evaluate(el=>el.tagName),'BUTTON','Photo picker must use native keyboard/button semantics');
   assert.equal(await preview.getAttribute('type'),'button','Photo picker must not submit the bottle form');
   const chooserPromise=page.waitForEvent('filechooser');
   await preview.click();
   const chooser=await chooserPromise;
   assert.equal(await chooser.element().getAttribute('aria-label'),'술병 사진 파일');
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=40;c.height=60;c.getContext('2d').fillRect(0,0,40,60);return c.toDataURL('image/png').split(',')[1]});
   await chooser.setFiles({name:'preview.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.editor-preview img').waitFor();
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),'미리보기 교체 병');
   // The preview image can render before asynchronous compression finishes.
   // A disabled button cannot receive keyboard focus, so wait for the picker to re-enable.
   await preview.waitFor({state:'visible'});
   await page.waitForFunction(() => { const el=document.querySelector('.editor-preview'); return el instanceof HTMLButtonElement && !el.disabled; });
   await preview.focus();
   assert.equal(await preview.evaluate(el=>document.activeElement===el),true,'Preview must be focusable after photo processing');
   const keyboardChooser=page.waitForEvent('filechooser');
   await preview.press('Enter');
   const enterChooser=await keyboardChooser;
   assert.equal(await enterChooser.element().getAttribute('aria-label'),'술병 사진 파일');
   await enterChooser.setFiles({name:'preview.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.waitForFunction(() => { const el=document.querySelector('.editor-preview'); return el instanceof HTMLButtonElement && !el.disabled; });
   await preview.focus();
   const spaceChooser=page.waitForEvent('filechooser');
   await preview.press('Space');
   const selectedBySpace=await spaceChooser;
   assert.equal(await selectedBySpace.element().getAttribute('aria-label'),'술병 사진 파일');
   await selectedBySpace.setFiles({name:'preview.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.close();
  }
  // Keyboard users can focus the preview and paste a copied image directly.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('미리보기 붙여넣기 병');
   const preview=page.getByRole('button',{name:'술병 사진 미리보기 · 눌러서 사진 선택'});
   await preview.focus();
   const result=await preview.evaluate(el=>{
    const canvas=document.createElement('canvas');canvas.width=36;canvas.height=48;
    canvas.getContext('2d').fillRect(0,0,36,48);
    const raw=atob(canvas.toDataURL('image/png').split(',')[1]);
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const image=new File([bytes],'copied.png',{type:'image/png'});
    const text=new File(['notes'],'notes.txt',{type:'text/plain'});
    const event=new Event('paste',{bubbles:true,cancelable:true});
    Object.defineProperty(event,'clipboardData',{value:{files:[text,image]}});
    el.dispatchEvent(event);
    return event.defaultPrevented;
   });
   assert.equal(result,true,'Pasting an image on the preview must consume the paste event');
   await page.locator('.editor-preview img').waitFor();
   assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),'미리보기 붙여넣기 병');
   await page.close();
  }

  // Rear-label native failures must recover through rear (not front) system picker.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   await page.addInitScript(()=>{window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:(name)=>name==='Camera',registerPlugin:()=>({getPhoto:async()=>{throw Error('Camera unavailable')}})};});
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=64;c.height=96;c.getContext('2d').fillRect(0,0,64,96);return c.toDataURL('image/png').split(',')[1]});
   const frontPicker=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:'라벨 사진 선택',exact:true}).click();
   await (await frontPicker).setFiles({name:'front.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.scan-photo').waitFor();
   const front=await page.locator('.scan-photo').getAttribute('src');
   await page.getByText('뒷면 라벨 추가 · 도수와 용량 보완').click();
   await page.getByRole('button',{name:'안드로이드 뒷면 촬영 재시도'}).click();
   await page.getByText('뒷면 촬영을 열지 못했어요. 뒷면 라벨 촬영 버튼으로 계속할 수 있어요.').waitFor();
   await page.getByRole('button',{name:'안드로이드 뒷면 앨범 재시도'}).click();
   await page.getByText('뒷면 앨범을 열지 못했어요. 뒷면 사진 선택 버튼으로 계속할 수 있어요.').waitFor();
   const backPicker=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:'뒷면 사진 선택',exact:true}).click();
   const chooser=await backPicker;
   assert.equal(await chooser.element().getAttribute('aria-label'),'뒷면 라벨 사진 파일');
   await chooser.setFiles({name:'back.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.scan-back-photo').waitFor();
   assert.equal(await page.locator('.scan-photo').getAttribute('src'),front,'Rear photo must not replace front photo');
   await page.close();
  }
  // Exercise the successful native Camera bridge, not just its failure fallback.
  // The mock supplies real PNG bytes through an app-local WebView URL; registration
  // must retain the converted image after a full Android IndexedDB reload.
  {
   const page=await browser.newPage({viewport:{width:412,height:844}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.addInitScript(()=>{
    window.Capacitor={
     getPlatform:()=> 'android',
     isPluginAvailable:name=>name==='Camera',
     nativePromise:async(plugin,method,options)=>{
      if(plugin!=='Camera'||method!=='getPhoto'||options.source!=='CAMERA')throw Error('Unexpected native bridge invocation');
      return {webPath:'http://127.0.0.1:5173/native-camera-fixture.png',format:'png'};
     }
    };
   });
   await page.goto('http://127.0.0.1:5173');
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=90;c.height=120;c.getContext('2d').fillRect(0,0,90,120);return c.toDataURL('image/png').split(',')[1]});
   await page.route('**/native-camera-fixture.png',route=>route.fulfill({status:200,contentType:'image/png',body:Buffer.from(png,'base64')}));
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
   await page.getByRole('button',{name:'사진 촬영',exact:true}).click();
   await page.locator('.editor-preview img').waitFor();
   const preview=await page.locator('.editor-preview img').getAttribute('src');
   assert(preview.startsWith('data:image/jpeg;base64,'),'Native photo must be decoded and normalized for persistent storage');
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill('네이티브 촬영 성공 병');
   await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).fill('40');
   await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).fill('700');
   await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
   await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
   await page.reload();
   await page.getByRole('button',{name:'네이티브 촬영 성공 병',exact:true}).waitFor();
   const saved=await page.evaluate(async()=>{
    const {readNativeSnapshot}=await import('/src/lib/nativeStore.ts');
    return (await readNativeSnapshot())?.bottles.find(b=>b.name==='네이티브 촬영 성공 병');
   });
   assert.equal(saved?.bottleImageUrl,preview,'Native capture must survive restart without image loss');
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('Android bridge simulation: camera/gallery chooser, invalid-image recovery, rotation, photo registration and IndexedDB reload PASS');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
