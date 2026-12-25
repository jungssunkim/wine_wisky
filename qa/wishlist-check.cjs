const { chromium } = require('@playwright/test');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.goto('http://127.0.0.1:5173');
    await page.getByRole('button',{name:'MY',exact:true}).click();
    await page.getByLabel('구매 예정 제품명').fill('테스트 위시');
    await page.getByRole('button',{name:'위시리스트 추가',exact:true}).click();
    await page.getByRole('button',{name:'테스트 위시 · 구매 예정',exact:true}).waitFor();
    const read = () => page.evaluate(async () => {
      const {parseBackup,serializeBackup} = await import('/src/lib/cabinetData.ts');
      const raw = localStorage.getItem('wine-wisky:cabinet:v1');
      return parseBackup(serializeBackup(JSON.parse(raw).bottles)).find(b=>b.name==='테스트 위시');
    });
    const before = await read();
    assert.equal(before.status,'wishlist');
    assert.equal(before.quantity,0);
    await page.getByRole('button',{name:'테스트 위시 · 구매 예정',exact:true}).click();
    await page.getByRole('button',{name:'구매 등록 · 정보 확인'}).click();
    await page.getByLabel('관리 상태').selectOption('owned');
    assert.equal(await page.getByLabel('도수 (%) *').inputValue(),'');
    assert.equal(await page.getByLabel('용량 (ml) *').inputValue(),'');
    // An unverified default from the wishlist must not become purchase metadata.
    await page.getByLabel('도수 (%) *').fill('45');
    await page.getByLabel('용량 (ml) *').fill('750');
    await page.getByLabel('관리 상태').selectOption('wishlist');
    await page.getByLabel('관리 상태').selectOption('owned');
    assert.equal(await page.getByLabel('도수 (%) *').inputValue(),'');
    assert.equal(await page.getByLabel('용량 (ml) *').inputValue(),'');
    // Native HTML required fields must prevent accidental conversion without verified values.
    await page.locator('form.bottle-editor button[type="submit"]').click();
    assert.equal((await read()).status,'wishlist');
    await page.getByLabel('도수 (%) *').fill('40');
    await page.getByLabel('용량 (ml) *').fill('700');
    await page.locator('form.bottle-editor button[type="submit"]').click();
    await page.getByRole('heading',{name:'테스트 위시'}).waitFor();
    const after=await read();
    assert.equal(after.status,'owned');
    assert.equal(after.quantity,1);
    assert.equal(after.abv,40);
    assert.equal(after.volumeMl,700);
    await page.reload();
    const persisted=await read();
    assert.equal(persisted.status,'owned');
    assert.equal(persisted.quantity,1);
    console.log('Wishlist validation, purchase transition, backup and reload PASS');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1)});
