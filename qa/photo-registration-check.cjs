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
   await page.goto('http://127.0.0.1:5173');
   await page.getByRole('button',{name:'술 추가',exact:true}).click();
   await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
   // Reproduce an Android shell that exposes a broken Camera proxy.
   // Restore it before saving to exercise the ordinary browser persistence path.
   await page.evaluate(()=>{window.Capacitor={getPlatform:()=> 'android',registerPlugin:()=>({getPhoto:async()=>{throw Error('Camera unavailable')}})}});
   const chooserPromise=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:button,exact:true}).click();
   const chooser=await chooserPromise;
   assert.equal(await chooser.element().getAttribute('aria-label'),input);
   await chooser.setFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')});
   await page.locator('.form-error').waitFor();
   const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=100;const ctx=c.getContext('2d');ctx.fillStyle='#aa7722';ctx.fillRect(0,0,80,100);return c.toDataURL('image/png').split(',')[1]});
   const retryPromise=page.waitForEvent('filechooser');
   await page.getByRole('button',{name:button,exact:true}).click();
   await (await retryPromise).setFiles({name:'label.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
   await page.locator('.scan-photo').waitFor();
   const image=await page.locator('.scan-photo').getAttribute('src');
   assert(image.startsWith('data:image/jpeg;base64,'));
   assert.equal(await page.locator('.form-error').count(),0);
   await page.evaluate(()=>{delete window.Capacitor});
   // Do not invoke OCR or a remote service: a valid photo alone is enough.
   await page.getByRole('button',{name:'직접 입력으로 진행',exact:true}).click();
   await page.getByRole('textbox',{name:'제품명 *',exact:true}).fill(name);
   await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).fill('40');
   await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).fill('700');
   await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
   await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
   await page.reload();
   await page.getByRole('button',{name,exact:true}).waitFor();
   const saved=await page.evaluate(name=>JSON.parse(localStorage.getItem('wine-wisky:cabinet:v1')).bottles.find(b=>b.name===name),name);
   assert.equal(saved.bottleImageUrl,image);
   assert.equal(saved.volumeMl,700);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('Camera and gallery chooser, invalid-image recovery, photo-only registration and reload PASS');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
