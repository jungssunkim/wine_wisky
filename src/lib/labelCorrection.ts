/** Optional OCR-only correction. All transformations are bounded and
 * never modify the persisted bottle image. Perspective correction here
 * addresses symmetric trapezoids, not arbitrary four-corner homography. */
export type LabelCorrection = { angle:number; topInset:number; bottomInset:number; curve:number; localLight:boolean };
export const defaultLabelCorrection:LabelCorrection={angle:0,topInset:0,bottomInset:0,curve:0,localLight:false};
export function normalizeLabelCorrection(input:Partial<LabelCorrection>={}):LabelCorrection {
 const n=(value:unknown,min:number,max:number)=>typeof value==="number"&&Number.isFinite(value)?Math.min(max,Math.max(min,value)):0;
 return {angle:n(input.angle,-15,15),topInset:n(input.topInset,0,30),bottomInset:n(input.bottomInset,0,30),curve:n(input.curve,0,40),localLight:input.localLight===true};
}
function canvas(width:number,height:number){
 const node=document.createElement("canvas");node.width=width;node.height=height;
 const ctx=node.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("사진 보정을 사용할 수 없어요.");
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
 ctx.fillStyle="#fff";ctx.fillRect(0,0,width,height);
 return {node,ctx};
}
export function correctLabelGeometry(source:HTMLCanvasElement, input:Partial<LabelCorrection>):HTMLCanvasElement {
 const c=normalizeLabelCorrection(input);
 const w=source.width,h=source.height;
 if(!w||!h||w>2032||h>2032||w*h>4200000)throw Error("보정 이미지 크기를 확인해 주세요.");
 let result=source;
 if(c.angle){
  const {node,ctx}=canvas(w,h);
  const rad=c.angle*Math.PI/180, sin=Math.abs(Math.sin(rad)),cos=Math.abs(Math.cos(rad));
  const fit=Math.min(w/(w*cos+h*sin),h/(h*cos+w*sin),1);
  ctx.translate(w/2,h/2);ctx.rotate(rad);ctx.scale(fit,fit);ctx.drawImage(result,-w/2,-h/2);result=node;
 }
 if(c.topInset||c.bottomInset){
  const {node,ctx}=canvas(w,h);
  for(let y=0;y<h;y++){
   const t=y/Math.max(1,h-1);
   const inset=w*(c.topInset*(1-t)+c.bottomInset*t)/100;
   ctx.drawImage(result,inset,y,Math.max(1,w-2*inset),1,0,y,w,1);
  }
  result=node;
 }
 if(c.curve){
  const {node,ctx}=canvas(w,h);
  // Inverse cylindrical projection, blend strength is deliberately limited.
  const theta=c.curve/40*Math.PI/3;
  const project=(x:number)=>(Math.sin((2*x/w-1)*theta)/Math.sin(theta)+1)*w/2;
  for(let x=0;x<w;x++){
   const left=project(x),right=project(x+1);
   ctx.drawImage(result,left,0,Math.max(.1,right-left),h,x,0,1,h);
  }
  result=node;
 }
 return result;
}
/** Estimate illumination using a small blurred grid instead of a full-size
 * convolution. Limit gain to avoid amplifying noise or inventing strokes.
 * Saturated glare cannot be recovered by this operation. */
export function balanceLabelLight(pixels:ImageData):void {
 const {width:w,height:h,data}=pixels;
 const cols=Math.min(24,w),rows=Math.min(24,h);
 const sums=new Float64Array(cols*rows),counts=new Uint32Array(cols*rows);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const p=(y*w+x)*4,i=Math.min(rows-1,Math.floor(y*rows/h))*cols+Math.min(cols-1,Math.floor(x*cols/w));
  const v=.299*data[p]+.587*data[p+1]+.114*data[p+2];
  // Bright label paper is a better illumination sample than dark ink.
  if(v>70){sums[i]+=v;counts[i]++;}
 }
 const background=new Float64Array(cols*rows);
 for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
  let sum=0,count=0;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=x+dx,yy=y+dy;if(xx<0||xx>=cols||yy<0||yy>=rows)continue;
   const i=yy*cols+xx;sum+=sums[i];count+=counts[i];
  }
  background[y*cols+x]=count?sum/count:180;
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const fx=Math.max(0,Math.min(cols-1,(x+.5)*cols/w-.5)),fy=Math.max(0,Math.min(rows-1,(y+.5)*rows/h-.5));
  const ix=Math.floor(fx),iy=Math.floor(fy),xx=Math.min(cols-1,ix+1),yy=Math.min(rows-1,iy+1),a=fx-ix,b=fy-iy;
  const light=(background[iy*cols+ix]*(1-a)+background[iy*cols+xx]*a)*(1-b)+(background[yy*cols+ix]*(1-a)+background[yy*cols+xx]*a)*b;
  const gain=Math.max(.85,Math.min(1.8,205/Math.max(80,light)));
  const p=(y*w+x)*4;for(let k=0;k<3;k++)data[p+k]=Math.min(255,Math.round(data[p+k]*gain));
 }
}
