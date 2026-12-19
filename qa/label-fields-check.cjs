const {chromium}=require('@playwright/test');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:412,height:844}});
 await page.goto('http://127.0.0.1:5173');
 const sample='ALMA\nDE CHILE\nLIMITED EDITION OAK AGED\nGRAN RESERVA\nCABERNET SAUVIGNON\n2024\nD.O. Maule Valley';
 const result=await page.evaluate(async sample=>{
  const {makeScanDraft,matchProducts}=await import('/src/data/productCatalog.ts');
  const {extractLabelFields}=await import('/src/lib/labelFields.ts');
  const {supplementLabelEvidence,reconcileLabelEvidence}=await import('/src/lib/labelQuality.ts');
  const partialFront='ALMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGNO';
  const alternateFront='LMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGN\n2024\nDO, Maule\nValley';
  const complemented=supplementLabelEvidence(partialFront,alternateFront,'front');
  const draft=makeScanDraft(sample);
  return {
   draft, complemented:extractLabelFields(complemented), complementedText:complemented, reverse:extractLabelFields(reconcileLabelEvidence(alternateFront,partialFront,'front')), partialFront,
   conflictSupplement:supplementLabelEvidence(partialFront+'\n2023',alternateFront,'front'),
   unrelatedSupplement:supplementLabelEvidence(partialFront,'OTHER WINE\nMERLOT\n2024','front'),
   rearSupplement:extractLabelFields(supplementLabelEvidence('ALCOHOL 13.5% VOL','750 MLL','back')),
   rearConflict:supplementLabelEvidence('ALCOHOL 13.5% VOL','14% VOL\n750 ML','back'),
   unknown:makeScanDraft('UNKNOWN BOTTLE'),
   wineBack:extractLabelFields('CABERNET SAUVIGNON\n13,5% vol\n75 cl'),
   duplicateUnit:extractLabelFields('ALCOHOL 13.5% VOL\n750 MLL'),
   invalidUnit:extractLabelFields('750 MLLX'),
   numericOnly:extractLabelFields('750 MLL'),
   numericAbvOnly:extractLabelFields('40% vol'),
   conflictingUnit:extractLabelFields('750 MLL\n375 ml'),
   sake:extractLabelFields('Junmai Daiginjo\nRice polishing ratio 45%\nAlcohol 16% vol\n720 ml'),
   conflict:extractLabelFields('Wine\n2019\n2020\n13% vol\n14% vol\n750 ml\n375 ml'),
   yearNotVintage:extractLabelFields('Wine\nEstablished 1998\n2023 bottling'),
   ambiguity:extractLabelFields('WHISKY\nGIN\nWINE'),
   percentages:extractLabelFields('100% agave\nTequila\n40% vol\n750ml'),
   localized:extractLabelFields('Vino tinto\nCosecha 2022\n750 밀리리터'),
   japanese:extractLabelFields('純米大吟醸\n精米歩合 45%\nアルコール分 16度\n720ml'),
   korean:extractLabelFields('막걸리\n알코올 6%\n750 밀리리터'),
   koreanWine:extractLabelFields('칠레 와인\n카베르네 소비뇽\n2024'),
   japaneseShochu:extractLabelFields('焼酎\nアルコール分 25度\n720ml'),
   accent:extractLabelFields('CARMÉNÈRE\nMaule Valley\n2023'),
   noisy:extractLabelFields('Age\nDE CHILE\nUMITED Son OAK AGE\nGRAN RESERVA\nCABERNET SAUVIGNO\n20124\nDo, ones'),
   combinedName:extractLabelFields('ALMA DE CHILE GRAN RESERVA CABERNET SAUVIGNON\n2024\nMAULE VALLEY'),
   collapsedLabel:extractLabelFields('ALMA DE CHILE CABERNET SAUVIGNON\n2024 D.O. Maule Valley'),
   labeledYear:extractLabelFields('EXAMPLE WINERY\nCHARDONNAY\nCosecha: 2022 Maipo Valley'),
   invalidYear:extractLabelFields('CHARDONNAY\n2024 bottling\n20124 Maule Valley'),
   yearConflict:extractLabelFields('CHARDONNAY\n2024 Maule Valley\nVintage 2023'),
   sameLineConflict:extractLabelFields('CHARDONNAY\nVintage 2024 Vintage 2023'),
   noBrand:extractLabelFields('CHILE CABERNET SAUVIGNON\n2024'),
   curvedLabel:extractLabelFields('LMA\nDE CHILE\nUMITED EDITION OAK AGE\nGRAN RESERVA\nCABERNET SAUVIGN\n2024\nDO, Maule\nValley'),
   shorterPrefix:extractLabelFields('CABERNET SAUV'),
   alonePrefix:extractLabelFields('SAUVIGN'),
   otherPrefix:extractLabelFields('CABERNET SAUVIGNIFICENT'),
   whisky:extractLabelFields('Single Malt Scotch Whisky\n12 Years Old\n43% vol\n700 ml'),
   matched:makeScanDraft('JOHNNIE WALKER BLACK LABEL 40% 700ml',undefined,matchProducts('JOHNNIE WALKER BLACK LABEL')[0])
  };
 },sample);
 const d=result.draft;
 assert.equal(result.reverse.name,d.name);assert.equal(result.reverse.vintage,2024);assert.equal(result.reverse.region,'Maule Valley');
 assert.equal(result.complemented.name,d.name);assert.equal(result.complemented.vintage,2024);assert.equal(result.complemented.region,'Maule Valley');
 assert(result.complementedText.startsWith(result.partialFront+'\n'));assert(!result.complementedText.includes('LMA\nDE CHILE\nGRAN RESERVA\nCABERNET SAUVIGN\n2024'));
 assert.equal(result.conflictSupplement,result.partialFront+'\n2023');assert.equal(result.unrelatedSupplement,result.partialFront);
 assert.equal(result.rearSupplement.abv,13.5);assert.equal(result.rearSupplement.volumeMl,750);assert.equal(result.rearConflict,'ALCOHOL 13.5% VOL');
 assert.equal(d.name,'Alma De Chile Gran Reserva Cabernet Sauvignon');
 assert.equal(d.brand,'Alma De Chile');assert.equal(d.category,'wine');assert.equal(d.ingredients,'Cabernet Sauvignon');assert.equal(d.vintage,2024);
 assert.equal(d.country,'Chile');assert.equal(d.region,'Maule Valley');assert.equal(d.style,'레드');
 assert.equal(d.abv,0);assert.equal(d.volumeMl,0);assert(d.priceIsUnknown);assert.equal(d.sourceLinks,undefined);
 assert.equal(result.unknown.name,'UNKNOWN BOTTLE');assert.equal(result.unknown.category,'other');
 assert.equal(result.wineBack.abv,13.5);assert.equal(result.wineBack.volumeMl,750);
 assert.equal(result.duplicateUnit.volumeMl,750);assert.equal(result.duplicateUnit.abv,13.5);
 assert.equal(result.invalidUnit.volumeMl,undefined);assert.equal(result.conflictingUnit.volumeMl,undefined);
 assert.equal(result.numericOnly.name,undefined);assert.equal(result.numericOnly.volumeMl,750);assert.equal(result.numericAbvOnly.name,undefined);assert.equal(result.numericAbvOnly.abv,40);
 assert.equal(result.sake.abv,16);assert.equal(result.sake.category,'sake');assert.equal(result.sake.volumeMl,720);
 assert.equal(result.conflict.vintage,undefined);assert.equal(result.conflict.abv,undefined);assert.equal(result.conflict.volumeMl,undefined);
 assert.equal(result.yearNotVintage.vintage,undefined);
 assert.equal(result.ambiguity.category,undefined);
 assert.equal(result.percentages.abv,40,'Explicit alcohol percentage wins over agave percentage');
 assert.equal(result.localized.vintage,2022);assert.equal(result.localized.volumeMl,750);
 assert.equal(result.japanese.abv,16);assert.equal(result.japanese.category,'sake');
 assert.equal(result.korean.abv,6);assert.equal(result.korean.category,'makgeolli');
 assert.equal(result.koreanWine.category,'wine');assert.equal(result.koreanWine.ingredients,'Cabernet Sauvignon');assert.equal(result.koreanWine.country,'Chile');
 assert.equal(result.japaneseShochu.category,'shochu');assert.equal(result.japaneseShochu.abv,25);
 assert.equal(result.accent.ingredients,'Carménère');assert.equal(result.accent.country,'Chile');
 assert.equal(result.noisy.ingredients,'Cabernet Sauvignon');assert.equal(result.noisy.category,'wine');
 assert.equal(result.noisy.name,undefined);assert.equal(result.noisy.brand,undefined);assert.equal(result.noisy.vintage,undefined);
 assert.equal(result.combinedName.name,'Alma De Chile Gran Reserva Cabernet Sauvignon');
 assert.equal(result.collapsedLabel.name,'Alma De Chile Cabernet Sauvignon');assert.equal(result.collapsedLabel.vintage,2024);assert.equal(result.collapsedLabel.region,'Maule Valley');
 assert.equal(result.labeledYear.vintage,2022);assert.equal(result.invalidYear.vintage,undefined);assert.equal(result.yearConflict.vintage,undefined);assert.equal(result.sameLineConflict.vintage,undefined);assert.equal(result.noBrand.name,undefined);
 assert.equal(result.curvedLabel.ingredients,'Cabernet Sauvignon');assert.equal(result.curvedLabel.category,'wine');
 assert.equal(result.curvedLabel.vintage,2024);assert.equal(result.curvedLabel.country,'Chile');assert.equal(result.curvedLabel.region,'Maule Valley');
 assert.equal(result.curvedLabel.name,undefined);assert.equal(result.curvedLabel.brand,undefined);
 assert.equal(result.shorterPrefix.ingredients,undefined);assert.equal(result.alonePrefix.ingredients,undefined);assert.equal(result.otherPrefix.ingredients,undefined);
 assert.equal(result.whisky.ageYears,12);assert.equal(result.whisky.country,'Scotland');
 assert.equal(result.matched.name,'Johnnie Walker Black Label');assert.equal(result.matched.abv,40);assert.equal(result.matched.volumeMl,700);
 await page.getByRole('button',{name:'술 추가',exact:true}).click();
 await page.getByRole('button',{name:'사진으로 술 찾기 · 영문 라벨',exact:true}).click();
 await page.getByRole('textbox',{name:'라벨 글자 확인·수정',exact:true}).fill(sample);
 await page.getByRole('button',{name:'글자로 제품 후보 찾기',exact:true}).click();
 await page.getByRole('region',{name:'라벨 자동 입력 초안'}).waitFor();
 await page.getByRole('button',{name:'추출 정보로 자동 입력',exact:true}).click();
 assert.equal(await page.getByRole('textbox',{name:'제품명 *',exact:true}).inputValue(),d.name);
 assert.equal(await page.getByRole('textbox',{name:'원산지',exact:true}).inputValue(),'Chile');
 assert.equal(await page.getByRole('textbox',{name:'지역',exact:true}).inputValue(),'Maule Valley');
 assert.equal(await page.getByRole('textbox',{name:'포도 품종',exact:true}).inputValue(),'Cabernet Sauvignon');
 assert.equal(await page.getByRole('spinbutton',{name:'빈티지 (연도)',exact:true}).inputValue(),'2024');
 assert.equal(await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).inputValue(),'');
 assert.equal(await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).inputValue(),'');
 await page.getByRole('spinbutton',{name:'도수 (%) *',exact:true}).fill('13.5');
 await page.getByRole('spinbutton',{name:'용량 (ml) *',exact:true}).fill('750');
 await page.getByRole('button',{name:'내 술장에 저장',exact:true}).click();
 await page.getByRole('heading',{name:'나의 술장',exact:true}).waitFor();
 await page.reload();
 const saved=await page.evaluate(name=>JSON.parse(localStorage.getItem('wine-wisky:cabinet:v1')).bottles.find(b=>b.name===name),d.name);
 assert.equal(saved.vintage,2024);assert.equal(saved.ingredients,'Cabernet Sauvignon');assert.equal(saved.region,'Maule Valley');
 console.log('Unknown-label structured extraction, ambiguity guards and confirmed registration persistence PASS');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
