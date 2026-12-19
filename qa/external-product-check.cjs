const {chromium}=require('@playwright/test');const assert=require('node:assert/strict');(async()=>{const b=await chromium.launch({headless:true,args:['--no-sandbox']});try{const p=await b.newPage({viewport:{width:390,height:844}});await p.route('https://world.openfoodfacts.org/api/v2/product/**',r=>r.fulfill({json:{status:1,code:'4006381333931',product:{code:'4006381333931',product_name:'Example test product',brands:'Test brand',quantity:'700 ml'}},headers:{'access-control-allow-origin':'*'}}));await p.goto('http://127.0.0.1:5173');await p.getByRole('button',{name:'술 추가',exact:true}).click();await p.getByRole('button',{name:'바코드로 등록',exact:true}).click();await p.getByLabel('바코드 숫자').fill('4006381333931');await p.getByRole('button',{name:'외부 상품 DB 검색',exact:true}).click();await p.getByRole('button',{name:'이 외부 후보 사용',exact:true}).click();assert.equal(await p.getByLabel('제품명 *').inputValue(),'Example test product');const valid=await p.evaluate(async()=>{const m=await import('/src/lib/externalProduct.ts');return !!m.parseExternalProduct({status:1,code:'4006381333932',product:{product_name:'Wrong'}},'4006381333931');});assert.equal(valid,false);
const oversized=await p.evaluate(async()=>{
 const m=await import('/src/lib/externalProduct.ts');
 const original=window.fetch;
 window.fetch=async()=>new Response(JSON.stringify({status:1,code:'4006381333931',product:{product_name:'X'.repeat(300000)}}),{status:200});
 try{await m.lookupExternalProduct('4006381333931',new AbortController().signal);return false}
 catch(e){return String(e).includes('너무 큽니다')}
 finally{window.fetch=original}
});assert.equal(oversized,true);
console.log('External lookup mocked candidate and mismatched code PASS');}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});