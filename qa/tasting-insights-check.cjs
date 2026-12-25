const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage({viewport:{width:360,height:800}});
  await page.goto("http://127.0.0.1:5173");
  const r=await page.evaluate(async()=>{
   const {analyzeTastings,localDay}=await import("/src/lib/tastingInsights.ts");
   const {bottles}=await import("/src/data/mockBottles.ts");
   const base={...bottles[0],entrySource:"manual",status:"owned",category:"whisky",quantity:1,rating:undefined};
   const today=localDay(),old=localDay(new Date(Date.now()-45*86400000));
   const t=(id,date,rating)=>({id,date,rating,note:"시음 노트",flavors:["오크","오크"]});
   const a={...base,id:"taste-a",name:"테스트 A",shortName:"테스트 A",tastings:[t("a1",today,5),t("a2",today,5),t("old",old,5)]};
   const b={...base,id:"taste-b",name:"테스트 B",shortName:"테스트 B",tastings:[t("b1",today,1)]};
   const c={...base,id:"taste-c",name:"구형 평점",shortName:"구형 평점",rating:4,tastings:undefined};
   const data=[a,b,c,{...a,id:"demo",entrySource:"demo"},{...a,id:"wishlist",status:"wishlist"}];
   const all=analyzeTastings(data,"all","all",today),recent=analyzeTastings(data,"30","all",today);
   localStorage.setItem("wine-wisky:cabinet:v1",JSON.stringify({version:1,bottles:data}));
   return {all:all.sessions,recent:recent.sessions,average:recent.average,flavor:recent.flavors[0],legacy:all.ratedProducts,filtered:analyzeTastings(data,"all","wine",today).sessions};
  });
  assert.equal(r.all,4);assert.equal(r.recent,3);assert.equal(r.average,3);
  assert.deepEqual(r.flavor,{tag:"오크",sessions:3,ratedProducts:2,average:3});assert.equal(r.legacy,3);assert.equal(r.filtered,0);
  await page.reload();await page.getByRole("button",{name:"MY",exact:true}).click();
  await page.getByRole("heading",{name:"나의 취향 분석",exact:true}).waitFor();
  await page.getByRole("button",{name:"최근 30일",exact:true}).click();
  await page.getByText("3.0/5 · 2종",{exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  console.log("Tasting periods, product-weighted averages, deduplicated flavor tags, legacy ratings and mobile UI PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
