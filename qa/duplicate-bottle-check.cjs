const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto("http://127.0.0.1:5173");
  const unit=await page.evaluate(async()=>{
   const {duplicateCandidates,mergeAdditionalPurchase,addStockQuantity}=await import("/src/lib/duplicateBottle.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const base={...bottles[0],id:"existing",name:"중복 테스트",shortName:"중복 테스트",brand:"",entrySource:"manual",category:"whisky",status:"owned",quantity:2,abv:40,volumeMl:700,remainingMl:250,openedAt:"2026-11-03",price:90000,priceIsUnknown:false,note:"원래 메모"};
   const draft={...base,id:"new",quantity:3,remainingMl:undefined,openedAt:undefined,price:80000,purchaseDate:"2026-12-01"};
   const result=mergeAdditionalPurchase(base,draft);
   const different=duplicateCandidates(draft,[{...base,volumeMl:1000},{...base,abv:43},{...base,vintage:2020}]).length;
   localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:[base]}));
   return {quantity:result.quantity,remaining:result.remainingMl,currentPrice:result.price,past:result.purchaseHistory[0].price,note:result.note,different,openedBlocked:!mergeAdditionalPurchase(base,{...draft,openedAt:"2026-12-01"}),limit:!addStockQuantity({...base,quantity:999},1)};
  });
  assert.deepEqual(unit,{quantity:5,remaining:250,currentPrice:90000,past:80000,note:"원래 메모",different:0,openedBlocked:true,limit:true});
  await page.reload();
  async function enter(){
   await page.getByRole("button",{name:"술 추가",exact:true}).click();
   await page.getByRole("button",{name:"내 술 직접 등록 · 사진 첨부",exact:true}).click();
   await page.getByRole("textbox",{name:"제품명 *",exact:true}).fill("중복 테스트");
   await page.getByLabel("도수 (%)").fill("40");
   await page.getByRole("spinbutton",{name:"용량 (ml) *",exact:true}).fill("700");
   await page.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
   await page.getByRole("dialog",{name:"이미 기록한 제품이 있어요"}).waitFor();
  }
  await enter();
  assert.equal(await page.evaluate(()=>!window.dispatchEvent(new Event("cabinet:android-back",{cancelable:true}))),true);
  await page.getByRole("dialog",{name:"이미 기록한 제품이 있어요"}).waitFor({state:"hidden"});
  assert.equal(await page.getByRole("textbox",{name:"제품명 *",exact:true}).inputValue(),"중복 테스트");
  await page.getByRole("button",{name:"내 술장에 저장",exact:true}).click();
  await page.getByRole("button",{name:"기존 2병 → 3병으로 추가",exact:true}).click();
  await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1")).bottles);
  assert.equal(saved.length,1);assert.equal(saved[0].quantity,3);assert.equal(saved[0].remainingMl,250);
  await page.getByRole("button",{name:"중복 테스트",exact:true}).click();
  await page.getByRole("button",{name:"같은 제품 수량 추가",exact:true}).click();
  await page.getByLabel("추가할 병 수").fill("2");
  await page.getByRole("button",{name:"수량 추가 저장",exact:true}).click();
  await page.getByText("보유 수량을 5병으로 변경했어요.",{exact:true}).waitFor();
  await page.reload();
  const final=await page.evaluate(()=>JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1")).bottles[0]);
  assert.equal(final.quantity,5);assert.equal(final.remainingMl,250);
  await enter();await page.getByRole("button",{name:"새로운 병으로 별도 등록",exact:true}).click();
  await page.getByRole("heading",{name:"나의 술장",exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1")).bottles.length),2);
  console.log("Duplicate review cancel, quantity merge, separate registration, historical price and stock preservation PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
