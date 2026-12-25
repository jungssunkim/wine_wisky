const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage();
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button',{name:'술 추가',exact:true}).click();
  await page.getByRole('button',{name:'내 술 직접 등록 · 사진 첨부',exact:true}).click();
  const input=page.locator('input[aria-label="술병 사진 파일"]');
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=100;c.getContext('2d').fillRect(0,0,80,100);return c.toDataURL('image/png').split(',')[1]});
  await input.setInputFiles({name:'photo.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('button',{name:'사진 제거',exact:true}).waitFor();
  const firstPhoto=await page.locator('.editor-preview img').first().getAttribute('src');
  const png2=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=80;c.height=100;const ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(0,0,80,100);return c.toDataURL('image/png').split(',')[1]});
  await input.setInputFiles({name:'replacement.png',mimeType:'image/png',buffer:Buffer.from(png2,'base64')});
  await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).waitFor();
  await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).click();
  assert.equal(await page.locator('.editor-preview img').first().getAttribute('src'),firstPhoto);
  assert.equal(await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).count(),0);
  await page.getByRole('button',{name:'사진 제거',exact:true}).click();
  await page.getByRole('button',{name:'사진 제거 취소'}).click();
  assert.equal(await page.getByRole('button',{name:'사진 제거',exact:true}).count(),1);
  assert.equal(await page.getByRole('button',{name:'사진 제거 취소'}).count(),0);
  // Removing an image starts a new selection, not a replacement of an older image.
  await page.getByRole('button',{name:'사진 제거',exact:true}).click();
  await input.setInputFiles({name:'new-after-remove.png',mimeType:'image/png',buffer:Buffer.from(png2,'base64')});
  await page.getByRole('button',{name:'사진 제거',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).count(),0,
    'A newly selected photo after removal must not offer a stale replacement undo');
  assert.equal(await page.getByRole('button',{name:'사진 제거 취소'}).count(),0);
  const newPhoto=await page.locator('.editor-preview img').first().getAttribute('src');
  assert.notEqual(newPhoto,firstPhoto);
  await input.setInputFiles({name:'another-replacement.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.getByRole('button',{name:'이전 사진으로 되돌리기'}).click();
  assert.equal(await page.locator('.editor-preview img').first().getAttribute('src'),newPhoto);
  // Slow Android gallery decode must be cancellable without changing the saved draft.
  // Hold blob image decoding long enough to exercise the visible cancel action.
  await page.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (!descriptor?.set || !descriptor.get) throw Error('Image src descriptor unavailable');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      configurable: true,
      get: descriptor.get,
      set(value) {
        if (typeof value === 'string' && value.startsWith('blob:')) {
          setTimeout(() => descriptor.set.call(this, value), 900);
        } else descriptor.set.call(this, value);
      }
    });
  });
  const photoBeforeCancel=await page.locator('.editor-preview img').first().getAttribute('src');
  await input.setInputFiles({name:'slow-gallery.png',mimeType:'image/png',buffer:Buffer.from(png2,'base64')});
  assert.equal(await page.getByRole('button',{name:'사진 처리 취소',exact:true}).count(),1, 'Only one cancel action must be visible during photo processing');
  await page.getByRole('button',{name:'사진 처리 취소',exact:true}).click();
  await page.getByText('사진 처리를 취소했어요. 기존 사진은 그대로 유지됩니다.').waitFor();
  await page.waitForTimeout(1100);
  assert.equal(await page.locator('.editor-preview img').first().getAttribute('src'),photoBeforeCancel,
    'A cancelled gallery decode must not replace the existing photo');
  assert.equal(await page.getByRole('button',{name:'사진 처리 취소',exact:true}).count(),0);
    console.log('Bottle photo removal undo PASS');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
