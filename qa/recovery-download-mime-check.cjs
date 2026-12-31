const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const {downloadText}=await import("/src/lib/cabinetData.ts");
   const original=URL.createObjectURL,originalRevoke=URL.revokeObjectURL,originalClick=HTMLAnchorElement.prototype.click;
   const blobs=[],downloads=[];
   URL.createObjectURL=blob=>{blobs.push(blob);return "blob:qa";};
   URL.revokeObjectURL=()=>{};
   HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
   try{
    downloadText("wine-wisky-unreadable-original.txt","{broken");
    downloadText("wine-wisky-backup.json",'{"version":1}');
    return {types:blobs.map(b=>b.type),downloads,raw:await blobs[0].text()};
   }finally{
    URL.createObjectURL=original;URL.revokeObjectURL=originalRevoke;HTMLAnchorElement.prototype.click=originalClick;
   }
  });
  assert.deepEqual(result,{types:["text/plain;charset=utf-8","application/json;charset=utf-8"],downloads:["wine-wisky-unreadable-original.txt","wine-wisky-backup.json"],raw:"{broken"});
  console.log("recovery text download MIME PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
