const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try {
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto("http://127.0.0.1:5173");
  await page.evaluate(async()=>{
   const {bottles}=await import("/src/data/mockBottles.ts");
   const manual={...bottles[0],id:"purchase-test",name:"테스트 위스키",shortName:"테스트 위스키",entrySource:"manual",status:"owned",quantity:2,volumeMl:700,price:98000,priceIsUnknown:false,purchaseDate:"2026-12-01",purchasePlace:"서울"};
   localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:[manual,{...bottles[1],entrySource:"demo"}]}));
  });
  await page.reload();
  await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByRole("button",{name:/테스트 위스키.*1건/}).click();
  const panel=page.getByRole("region",{name:"구매가 이력",exact:true});
  await panel.getByText("현재 등록 구매가 · 98,000원",{exact:true}).waitFor();
  await panel.getByRole("button",{name:"과거 구매가 기록 추가",exact:true}).click();
  await panel.getByLabel("과거 구매일").fill("2026-10-01");
  await panel.getByLabel("과거 병당 가격 (원)").fill("100000");
  await panel.getByLabel("과거 병 용량 (ml)").fill("1000");
  await panel.getByLabel("과거 구매처").fill("도쿄");
  await panel.getByRole("button",{name:"과거 구매가 저장",exact:true}).click();
  await panel.getByText("기록상 100 ml당 10,000원 ~ 14,000원",{exact:true}).waitFor();
  await panel.getByRole("button",{name:"가격 수정",exact:true}).click();
  await panel.getByLabel("과거 병당 가격 (원)").fill("90000");
  await panel.getByRole("button",{name:"과거 구매가 저장",exact:true}).click();
  await panel.getByText("기록상 100 ml당 9,000원 ~ 14,000원",{exact:true}).waitFor();
  const data=await page.evaluate(async()=>{
   const {serializeBackup,parseBackup}=await import("/src/lib/cabinetData.ts");
   const {validateSnapshot,encodeNativeSnapshot,decodeNativeSnapshot}=await import("/src/lib/nativeSnapshotCodec.ts");
   const {purchaseComparison}=await import("/src/lib/purchaseHistory.ts");
   const state=JSON.parse(localStorage.getItem("wine-wisky:cabinet:v1"));
   const original=state.bottles[0],entry=original.purchaseHistory[0];
   const serialized=serializeBackup(state.bottles);
   const backup=parseBackup(serialized)[0];
   const decoded=await decodeNativeSnapshot(await encodeNativeSnapshot(state));
   const invalids=[{...entry,date:"2026-02-31"},{...entry,volumeMl:0},{...entry,price:-1}];
   const invalid=invalids.every(p=>!validateSnapshot({...state,bottles:[{...original,purchaseHistory:[p]}]}));
   const duplicate=!validateSnapshot({...state,bottles:[{...original,purchaseHistory:[entry,entry]}]});
   return {version:JSON.parse(serialized).version,quantity:original.quantity,price:original.price,entry,backup:backup.purchaseHistory[0],native:decoded.bottles[0].purchaseHistory[0],invalid,duplicate,
     unknown:purchaseComparison({...original,priceIsUnknown:true,purchaseHistory:[]}).count===0};
  });
  assert.equal(data.version,2);assert.equal(data.quantity,2);assert.equal(data.price,98000);assert.equal(data.entry.price,90000);
  assert.deepEqual(data.backup,data.entry);assert.deepEqual(data.native,data.entry);
  assert(data.invalid&&data.duplicate&&data.unknown);
  await page.reload();
  await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByLabel("구매가 검색").fill("도쿄");
  await page.getByRole("button",{name:/테스트 위스키.*2건/}).click();
  await panel.getByText("기록상 100 ml당 9,000원 ~ 14,000원",{exact:true}).waitFor();
  await panel.getByRole("button",{name:"가격 삭제",exact:true}).click();
  await panel.getByRole("button",{name:"취소",exact:true}).click();
  assert.equal(await panel.getByText("90,000원 · 1,000 ml",{exact:true}).count(),1);
  await panel.getByRole("button",{name:"가격 삭제",exact:true}).click();
  await panel.getByRole("button",{name:"가격 삭제 확인",exact:true}).click();
  await panel.getByText("가격 기록을 삭제했어요.",{exact:true}).waitFor();
  assert.equal(await panel.getByText("90,000원 · 1,000 ml",{exact:true}).count(),0);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
  assert(!overflow,"360px page must not overflow");
  console.log("purchase history UI, backup, validation, reload and precise deletion PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
