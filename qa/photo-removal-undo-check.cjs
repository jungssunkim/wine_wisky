const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  const editor=await page.locator('button').filter({hasText:/내 술 직접 등록|직접 등록/}).first();
  await editor.click();
  const input=page.locator('input[aria-label="술병 사진 파일"]');
  await input.setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
  await page.getByRole('button',{name:'사진 제거',exact:true}).waitFor();
  await page.getByRole('button',{name:'사진 제거',exact:true}).click();
  await page.getByRole('button',{name:'사진 제거 취소'}).click();
  assert.equal(await page.getByRole('button',{name:'사진 제거',exact:true}).count(),1);
  assert.equal(await page.getByRole('button',{name:'사진 제거 취소'}).count(),0);
  console.log('Bottle photo removal undo PASS');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
