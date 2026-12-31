const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:412,height:844}});
 await page.goto('http://127.0.0.1:5173');
 await page.getByRole('button',{name:'술 추가',exact:true}).click();
 await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=160;c.getContext('2d').fillRect(0,0,120,160);return c.toDataURL().split(',')[1]});
 await page.locator('input[aria-label="라벨 사진 파일"]').setInputFiles([{name:'front.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')},{name:'back.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')}]);
 await page.locator('.scan-photo').waitFor();
 await page.locator('.scan-back-photo').waitFor();
 const original=await page.locator('.scan-photo').getAttribute('src');
 const front='ALMA DE CHILE\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY';
 const rear='13.5% vol\n750 ml';
 await page.evaluate(({front,rear})=>{
  window.pairCalls=0;window.pairRelease=undefined;
  window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:()=>true,nativePromise:async()=>{
   const call=++window.pairCalls;
   if(call===1)return {text:front};
   if(call===2)return new Promise(resolve=>{window.pairRelease=()=>resolve({text:'99% vol\n999 ml'})});
   return {text:rear};
  }};
 },{front,rear});
 const main=page.getByRole('textbox',{name:'라벨 글자 확인·수정',exact:true});
 const back=page.getByRole('textbox',{name:'뒷면 라벨 글자',exact:true});
 await page.getByRole('button',{name:'앞면·뒷면 함께 읽기',exact:true}).click();
 await page.waitForFunction(()=>window.pairCalls===2&&typeof window.pairRelease==='function');
 assert.equal(await main.inputValue(),front);
 await page.getByRole('button',{name:'인식 취소',exact:true}).click();
 await page.evaluate(()=>window.pairRelease());
 assert.equal(await back.inputValue(),'');
 await main.fill(front+'\n직접 수정');
 await page.getByRole('button',{name:'남은 라벨 이어서 읽기',exact:true}).click();
 await page.waitForFunction(expected=>[...document.querySelectorAll('textarea')].some(e=>e.value===expected),rear);
 assert.equal(await main.inputValue(),front+'\n직접 수정');
 assert.equal(await back.inputValue(),rear);
 assert.equal(await page.evaluate(()=>window.pairCalls),3,'completed front must not be re-read');
 assert.equal(await page.locator('.scan-photo').getAttribute('src'),original);
 await page.getByRole('button',{name:'추출 정보로 자동 입력',exact:true}).click();
 assert.equal(await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).inputValue(),'13.5');
 assert.equal(await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).inputValue(),'750');
 console.log('Paired OCR cancellation, late result rejection, resume missing side and manual edit preservation PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
