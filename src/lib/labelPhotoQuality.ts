import { normalizeLabelCrop, type LabelCrop } from "./labelImage";

export type PhotoQuality = {
 width:number;height:number;brightness:number;contrast:number;darkFraction:number;whiteFraction:number;
 warnings:string[];
};
/** Low-cost heuristics on the selected region, not OCR confidence, autofocus
 * detection, or proof of glare. No image data leaves the device. */
export async function inspectLabelPhoto(source:string,crop:boolean|LabelCrop=false):Promise<PhotoQuality>{
 const image=new Image();image.src=source;await image.decode();
 const w=image.naturalWidth,h=image.naturalHeight;
 if(!w||!h||w>2000||h>2000)throw Error("사진 크기를 확인하지 못했어요.");
 const e=normalizeLabelCrop(crop);
 const width=Math.max(1,Math.round(w*(100-e.left-e.right)/100));
 const height=Math.max(1,Math.round(h*(100-e.top-e.bottom)/100));
 const scale=Math.min(1,160/Math.max(width,height));
 const node=document.createElement("canvas");node.width=Math.max(1,Math.round(width*scale));node.height=Math.max(1,Math.round(height*scale));
 const ctx=node.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("사진 품질을 확인할 수 없어요.");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,node.width,node.height);
 ctx.drawImage(image,Math.min(w-width,Math.round(w*e.left/100)),Math.min(h-height,Math.round(h*e.top/100)),width,height,0,0,node.width,node.height);
 const {data}=ctx.getImageData(0,0,node.width,node.height);
 const hist=new Uint32Array(256);
 let sum=0,dark=0,white=0;
 for(let i=0;i<data.length;i+=4){
  const l=Math.round(.299*data[i]+.587*data[i+1]+.114*data[i+2]);hist[l]++;sum+=l;
  if(l<=35)dark++;if(l>=248)white++;
 }
 const count=data.length/4;
 const percentile=(f:number)=>{let n=0;for(let i=0;i<256;i++){n+=hist[i];if(n>=count*f)return i;}return 255;};
 const brightness=Math.round(sum/count),contrast=percentile(.95)-percentile(.05),darkFraction=dark/count,whiteFraction=white/count;
 const warnings:string[]=[];
 if(Math.max(width,height)<650||Math.min(width,height)<180)warnings.push("인식 영역이 작아요. 라벨을 가까이에서 다시 촬영하면 작은 글씨에 도움이 됩니다.");
 if(brightness<75||darkFraction>.65)warnings.push("선택 영역이 어두워요. 조명을 추가하거나 그림자 보정을 사용해 보세요.");
 if(whiteFraction>.55)warnings.push("밝은 영역이 많아요. 반사로 글자가 가려졌는지 확인해 주세요. 흰색 라벨 자체도 이렇게 표시될 수 있어요.");
 if(contrast<45)warnings.push("명암 차이가 작아요. 초점과 글자 대비를 확인하거나 조명 보정을 사용해 보세요.");
 return {width,height,brightness,contrast,darkFraction,whiteFraction,warnings};
}
