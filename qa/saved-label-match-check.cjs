const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:412,height:844}});
  await page.goto('http://127.0.0.1:5173');
  const result=await page.evaluate(async()=>{
   const {makeScanDraft}=await import('/src/data/productCatalog.ts');
   const {matchSavedLabels,makeSavedLabelDraft}=await import('/src/lib/savedLabelMatch.ts');
   const raw='ALMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGNON\n2024\nMAULE VALLEY';
   const bottle={...makeScanDraft(raw),id:'my-alma',abv:13.5,volumeMl:750,price:19900,priceIsUnknown:false,purchasePlace:'Shop',quantity:4,tastings:[],favorite:true,entrySource:'manual',vintage:2024};
   const exact=matchSavedLabels(raw,[bottle,{...bottle,id:'duplicate'}]);
   const wrongYear=matchSavedLabels(raw.replace('2024','2023'),[bottle]);
   const wrongVariety=matchSavedLabels(raw.replace('CABERNET SAUVIGNON','MERLOT'),[bottle]);
   const demo=matchSavedLabels(raw,[{...bottle,entrySource:'demo'}]);
   const next=makeSavedLabelDraft('Alma De Chile Gran Reserva Cabernet Sauvignon',undefined,bottle);
   const partial=matchSavedLabels('ALMA',[bottle]);
   const conflictingVintage=matchSavedLabels(raw+'\n2023',[bottle]);
   const whiskyText='HIGHLAND EXAMPLE\nSINGLE MALT SCOTCH WHISKY\n12 YEARS OLD';
   const whisky={...makeScanDraft(whiskyText),id:'my-whisky',entrySource:'manual'};
   const conflictingAge=matchSavedLabels(whiskyText+'\n18 YEARS OLD',[whisky]);
   const ageDraft=makeSavedLabelDraft(whiskyText+'\n18 YEARS OLD',undefined,whisky);
   return {exact:exact.map(x=>x.id),wrongYear:wrongYear.length,wrongVariety:wrongVariety.length,demo:demo.length,partial:partial.length,conflictingVintage:conflictingVintage.length,conflictingAge:conflictingAge.length,ageDraft,next};
  });
  assert.deepEqual(result.exact,['my-alma']);
  assert.equal(result.wrongYear,0);assert.equal(result.wrongVariety,0);assert.equal(result.demo,0);assert.equal(result.partial,0);
  assert.equal(result.next.name,'Alma De Chile Gran Reserva Cabernet Sauvignon');
  assert.equal(result.next.vintage,undefined);
  assert.equal(result.conflictingVintage,0);assert.equal(result.conflictingAge,0);assert.equal(result.ageDraft.ageYears,undefined);
  assert.equal(result.next.price,0);assert.equal(result.next.abv,0);assert.equal(result.next.volumeMl,0);
  assert.equal(result.next.purchasePlace,undefined);assert.equal(result.next.quantity,undefined);assert.equal(result.next.favorite,undefined);
  assert.equal(result.next.tastings,undefined);assert.equal(result.next.bottleImageUrl,undefined);
  assert.equal(result.next.country,'Chile');assert.equal(result.next.region,'Maule Valley');
  console.log('Saved product exact identity, variant rejection, duplicate grouping and no purchase-data leakage PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
