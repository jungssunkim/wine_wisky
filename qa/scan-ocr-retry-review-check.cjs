const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button',{name:'술 추가',exact:true}).click();
  await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
  const first='ALMA DE CHILE\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY';
  const second=first.replace('2024','2023');
  const image=await page.evaluate(()=>{
   const c=document.createElement('canvas');c.width=120;c.height=160;c.getContext('2d').fillRect(0,0,120,160);
   return c.toDataURL('image/png').split(',')[1];
  });
  await page.locator('input[aria-label="라벨 사진 파일"]').setInputFiles({name:'label.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await page.locator('.scan-photo').waitFor();
  await page.evaluate(({first,second})=>{
   let calls=0;window.Capacitor={getPlatform:()=> 'android',isPluginAvailable:()=>true,nativePromise:async()=>({text:++calls===1?first:second})};
  },{first,second});
  const read=page.getByRole('button',{name:'영문 라벨 읽기',exact:true});
  const label=page.getByRole('textbox',{name:'라벨 글자 확인·수정',exact:true});
  await read.click();
  await page.waitForFunction(expected=>document.querySelector('.scan-query textarea')?.value===expected,first);
  await page.getByText(/기기 내장 OCR \(ML Kit\)/).first().waitFor();
  await label.fill(first+'\n직접 수정');
  await read.click();
  const review=page.getByRole('region',{name:'다시 읽은 라벨 비교'});
  await review.waitFor();
  assert.equal(await label.inputValue(),first+'\n직접 수정');
  assert.equal(await review.locator('pre').innerText(),second);
  await review.getByRole('button',{name:'기존 글자 유지',exact:true}).click();
  assert.equal(await label.inputValue(),first+'\n직접 수정');
  await read.click();await review.waitFor();
  await review.getByRole('button',{name:'다시 읽은 글자 적용',exact:true}).click();
  assert.equal(await label.inputValue(),second);
  assert.equal(await review.count(),0);
  console.log('OCR engine diagnostics and explicit retry comparison preserve user corrections PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
