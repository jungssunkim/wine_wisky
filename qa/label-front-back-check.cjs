const { chromium }=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  const front='ALMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY';
  const result=await page.evaluate(async front=>{
   const {makeScanDraft,matchProducts}=await import('/src/data/productCatalog.ts');
   const conflicts=new Set();const product=matchProducts('JOHNNIE WALKER BLACK LABEL')[0];
   const catalogConflict=makeScanDraft('JOHNNIE WALKER BLACK LABEL\n40% VOL\n43% VOL',undefined,product,'',conflicts);
   const catalogMissing=makeScanDraft('JOHNNIE WALKER BLACK LABEL',undefined,product);
   return {catalogConflict,catalogMissing,conflicts:[...conflicts],normal:makeScanDraft(front,undefined,undefined,'PRODUCT OF CHILE\n13,5% vol\n750 ml'),conflict:makeScanDraft(front+'\n13% vol\n750 ml',undefined,undefined,'14% vol\n375 ml')};
  },front);
  assert.equal(result.normal.name,'Alma De Chile Gran Reserva Cabernet Sauvignon');
  assert.equal(result.normal.abv,13.5);assert.equal(result.normal.volumeMl,750);assert.equal(result.normal.vintage,2024);
  assert.equal(result.catalogConflict.abv,0,'catalog ABV must not mask conflicting label evidence');
  assert.equal(result.catalogMissing.abv,40);assert.deepEqual(result.conflicts,['abv']);
  assert.equal(result.conflict.abv,0);assert.equal(result.conflict.volumeMl,0);
  await page.getByRole('button',{name:'술 추가',exact:true}).click();
  await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=160;const x=c.getContext('2d');x.fillStyle='#999';x.fillRect(0,0,100,160);return c.toDataURL().split(',')[1]});
  await page.locator('input[aria-label="라벨 사진 파일"]').setInputFiles({name:'front.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('.scan-photo').waitFor();
  const original=await page.locator('.scan-photo').getAttribute('src');
  await page.getByRole('textbox',{name:'라벨 글자 확인·수정',exact:true}).fill(front);
  await page.getByRole('button',{name:'글자로 제품 후보 찾기',exact:true}).click();
  await page.getByText('뒷면 라벨 추가 · 도수와 용량 보완',{exact:true}).click();
  await page.locator('input[aria-label="뒷면 라벨 사진 파일"]').setInputFiles({name:'back.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('.scan-back-photo').waitFor();
  const back=page.getByRole('textbox',{name:'뒷면 라벨 글자',exact:true});
  await back.fill('13,5% vol\n14% vol\n750 ml\n375 ml');
  const draft=page.getByRole('region',{name:'라벨 자동 입력 초안'});
  await draft.getByText(/서로 다른 도수·용량 값/).waitFor();
  assert.equal(await draft.getByText('충돌 · 확인 필요',{exact:true}).count(),2);
  await back.fill('13,5% vol\n750 ml');
  assert.equal(await draft.getByText(/서로 다른 도수·용량 값/).count(),0);
  assert.equal(await page.locator('.scan-photo').getAttribute('src'),original);
  await page.getByRole('button',{name:'추출 정보로 자동 입력',exact:true}).click();
  assert.equal(await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).inputValue(),'13.5');
  assert.equal(await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).inputValue(),'750');
  await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
  await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
  const saved=await page.evaluate(name=>JSON.parse(localStorage.getItem('wine-wisky:cabinet:v1')).bottles.find(b=>b.name===name),result.normal.name);
  assert.equal(saved.bottleImageUrl,original);assert.equal(saved.abv,13.5);assert.equal(saved.volumeMl,750);
  console.log('Front/back label supplementation, conflicting values and original front photo persistence PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
