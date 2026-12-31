const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const page = await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button',{name:'술 추가',exact:true}).click();
  await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
  const image = await page.evaluate(() => {const c=document.createElement('canvas');c.width=80;c.height=120;c.getContext('2d').fillRect(0,0,80,120);return c.toDataURL('image/png').split(',')[1]});
  const rear = page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'뒷면 사진 선택',exact:true}).click();
  await (await rear).setFiles({name:'rear.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  const img=page.locator('.scan-back-photo');
  await img.waitFor();
  const dimensions=async()=>img.evaluate(async el=>{await el.decode();return [el.naturalWidth,el.naturalHeight]});
  const original=await dimensions();
  await page.getByRole('button',{name:'뒷면 사진 90도 회전'}).click();
  await page.getByText('뒷면 사진을 시계 방향으로 90도 회전했어요.').waitFor();
  assert.deepEqual(await dimensions(),[original[1],original[0]]);
  await page.getByRole('button',{name:'뒷면 사진 왼쪽 90도 회전'}).click();
  await page.getByText('뒷면 사진을 반시계 방향으로 90도 회전했어요.').waitFor();
  assert.deepEqual(await dimensions(),original);
  assert.equal(await page.locator('.scan-photo').count(),0,'Rear edits must not create a front photo');
  // The photo itself is a discoverable replacement control; replacing the rear
  // label must not create or change the front label.
  const replaceRear=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'뒷면 라벨 사진 교체'}).click();
  const rearChooser=await replaceRear;
  assert.equal(await rearChooser.element().getAttribute('aria-label'),'뒷면 라벨 사진 파일');
  await rearChooser.setFiles({name:'replacement.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await page.getByText('뒷면 사진을 준비했어요. 뒷면 라벨 읽기를 눌러 주세요.').waitFor();
  assert.equal(await page.locator('.scan-photo').count(),0);
  // Selecting a new front is a new bottle: old rear data must be cleared.
  const front=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'라벨 사진 선택',exact:true}).click();
  await (await front).setFiles({name:'front.png',mimeType:'image/png',buffer:Buffer.from(image,'base64')});
  await page.locator('.scan-photo').waitFor();
  assert.equal(await page.locator('.scan-back-photo').count(),0);
  const replaceFront=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:'앞면 라벨 사진 교체'}).click();
  assert.equal(await (await replaceFront).element().getAttribute('aria-label'),'라벨 사진 파일');

  await page.close();
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
