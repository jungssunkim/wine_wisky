const {chromium}=require("@playwright/test");
const assert=require("node:assert/strict");
(async()=>{
 const browser=await chromium.launch({headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();
  await page.goto("http://127.0.0.1:5173");
  const result=await page.evaluate(async()=>{
   const {prepareBottlePhoto,isLocalPhoto,MAX_PHOTO_LENGTH}=await import("/src/lib/bottlePhoto.ts");
   const source=document.createElement("canvas");source.width=900;source.height=900;
   const ctx=source.getContext("2d");ctx.fillStyle="#a55";ctx.fillRect(0,0,900,900);
   const sourceBlob=await new Promise(resolve=>source.toBlob(resolve,"image/png"));
   const file=new File([sourceBlob],"test.png",{type:"image/png"});
   const original=HTMLCanvasElement.prototype.toDataURL;
   const calls=[];
   HTMLCanvasElement.prototype.toDataURL=function(type,quality){
     calls.push({width:this.width,quality});
     if(this.width>480)return "data:image/jpeg;base64,"+"A".repeat(MAX_PHOTO_LENGTH);
     return original.call(this,type,quality);
   };
   try{
    const result=await prepareBottlePhoto(file);
    return {valid:isLocalPhoto(result),retriedQuality:calls.some(c=>c.width===800&&c.quality===0.5),retriedSize:calls.some(c=>c.width===480),underLimit:result.length<=MAX_PHOTO_LENGTH};
   }finally{HTMLCanvasElement.prototype.toDataURL=original;}
  });
  assert.deepEqual(result,{valid:true,retriedQuality:true,retriedSize:true,underLimit:true});
  console.log("photo compression fallback PASS");
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
