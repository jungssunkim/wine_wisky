const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
  const page=await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  const result=await page.evaluate(async()=>{
   const {normalizeLabelCorrection,balanceLabelLight,correctLabelGeometry}=await import('/src/lib/labelCorrection.ts');
   const {prepareLabelImages,normalizeLabelCrop,brandLabelCrop,lowerLabelCrop}=await import('/src/lib/labelImage.ts');
   const c=document.createElement('canvas');c.width=400;c.height=600;const x=c.getContext('2d');
   x.fillStyle='#786b58';x.fillRect(0,0,200,600);x.fillStyle='#e8d9bb';x.fillRect(200,0,200,600);
   x.fillStyle='#302117';x.font='bold 25px serif';x.fillText('CABERNET',140,220);
   const source=c.toDataURL();const normal=await prepareLabelImages(source);
   const fixed=await prepareLabelImages(source,false,{angle:5,topInset:6,bottomInset:2,curve:15,localLight:true});
   const image=new Image();image.src=fixed.primary;await image.decode();
   const pix=x.getImageData(0,0,400,600);const before=Math.abs(pix.data[(100*400+50)*4]-pix.data[(100*400+350)*4]);
   balanceLabelLight(pix);const after=Math.abs(pix.data[(100*400+50)*4]-pix.data[(100*400+350)*4]);
   return {sourceUnchanged:c.toDataURL()===source,changed:fixed.primary!==normal.primary,size:[image.naturalWidth,image.naturalHeight],before,after,clamped:normalizeLabelCorrection({angle:99,topInset:-1,bottomInset:999,curve:NaN}),defaultSame:correctLabelGeometry(c,{})===c,brand:normalizeLabelCrop(brandLabelCrop),lower:normalizeLabelCrop(lowerLabelCrop),bounded:normalizeLabelCrop({left:60,right:60,top:60,bottom:60})};
  });
  assert(result.sourceUnchanged&&result.changed&&result.defaultSame);assert(result.after<result.before);
  assert.equal(result.brand.bottom,65);assert.equal(result.lower.top,55);assert.deepEqual(result.bounded,{left:35,right:35,top:60,bottom:10});
  assert(Math.max(...result.size)<=2032);assert.deepEqual(result.clamped,{angle:15,topInset:0,bottomInset:30,curve:0,localLight:false});
  await page.getByRole('button',{name:'술 추가',exact:true}).click();
  await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
  const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=180;const x=c.getContext('2d');x.fillStyle='#999';x.fillRect(0,0,120,180);x.fillStyle='#222';x.fillRect(20,30,80,10);return c.toDataURL().split(',')[1]});
  await page.locator('input[aria-label="라벨 사진 파일"]').setInputFiles({name:'label.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
  await page.locator('.scan-photo').waitFor();
  const original=await page.locator('.scan-photo').getAttribute('src');
  await page.getByText('라벨 기울기·곡면·조명 보정',{exact:true}).click();
  const slider=page.getByRole('slider',{name:'기울기',exact:true});
  await slider.focus();for(let i=0;i<10;i++)await slider.press('ArrowRight');
  assert.equal(await slider.inputValue(),'5');
  await page.getByRole('checkbox',{name:'그림자 및 불균일한 조명 보정'}).check();
  await page.getByRole('button',{name:'보정 미리보기',exact:true}).click();
  await page.getByAltText('보정한 인식용 라벨').waitFor();
  assert.equal(await page.locator('.scan-photo').getAttribute('src'),original);
  await page.getByRole('button',{name:'보정 초기화',exact:true}).click();
  assert.equal(await page.getByRole('slider',{name:'기울기',exact:true}).inputValue(),'0');
  assert.equal(await page.getByAltText('보정한 인식용 라벨').count(),0);
  await page.getByText('라벨 인식 범위 조정',{exact:true}).click();
  await page.getByRole('button',{name:'상단 브랜드 집중',exact:true}).click();
  assert.equal(await page.getByRole('slider',{name:'아래쪽 인식 제외 범위',exact:true}).inputValue(),'65');
  await page.getByRole('button',{name:'하단 품종·빈티지 집중',exact:true}).click();
  assert.equal(await page.getByRole('slider',{name:'위쪽 인식 제외 범위',exact:true}).inputValue(),'55');
  assert.equal(await page.locator('.scan-photo').getAttribute('src'),original);
  console.log('Bounded geometry, illumination correction, focused crop presets and original photo preservation PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
