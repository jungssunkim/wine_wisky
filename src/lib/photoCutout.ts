import { isLocalPhoto } from "./bottlePhoto";
export function removeEdgeBackground(data:ImageData,tolerance:number):number {
 const {width:w,height:h,data:p}=data;
 if(!w||!h||w*h>640000||!Number.isFinite(tolerance)||tolerance<10||tolerance>100)throw new Error("사진 크기 또는 배경 제거 강도를 확인해 주세요.");
 const corners=[0,w-1,(h-1)*w,w*h-1].map(i=>[p[i*4],p[i*4+1],p[i*4+2]]);
 const rgb=[0,1,2].map(k=>corners.map(c=>c[k]).sort((a,b)=>a-b).slice(1,3).reduce((a,b)=>a+b,0)/2);
 // A mixed-color border is not a reliable background reference. Fail closed
 // instead of erasing the bottle using an arbitrary median corner color.
 const spread=Math.max(...corners.flatMap(a=>corners.map(b=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]))));
 if(spread>90)throw new Error("사진 가장자리 색상이 일정하지 않아 자동 제거할 수 없어요. 단색 배경 사진을 사용해 주세요.");
 const dist=(i:number)=>Math.hypot(p[i*4]-rgb[0],p[i*4+1]-rgb[1],p[i*4+2]-rgb[2]);
 const visited=new Uint8Array(w*h),queue=new Int32Array(w*h);let head=0,tail=0;
 function push(i:number){if(!visited[i]&&(p[i*4+3]===0||dist(i)<=tolerance)){visited[i]=1;queue[tail++]=i;}}
 for(let x=0;x<w;x++){push(x);push((h-1)*w+x);}
 for(let y=0;y<h;y++){push(y*w);push(y*w+w-1);}
 let removed=0,remaining=0;
 while(head<tail){const i=queue[head++];if(p[i*4+3])removed++;p[i*4+3]=0;const x=i%w;if(x>0)push(i-1);if(x<w-1)push(i+1);if(i>=w)push(i-w);if(i<w*(h-1))push(i+w);}
 for(let i=0;i<w*h;i++)if(p[i*4+3])remaining++;
 if(removed===0||remaining<w*h*0.04)throw new Error("배경을 안전하게 분리하지 못했어요. 강도를 바꾸거나 원본을 유지해 주세요.");
 return removed;
}
export async function createCutout(photo:string,tolerance:number):Promise<string>{
 if(!isLocalPhoto(photo))throw new Error("사진 형식을 확인해 주세요.");
 const img=await new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(new Error("사진을 읽지 못했어요."));i.src=photo;});
 const scale=Math.min(1,800/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const ctx=canvas.getContext("2d");if(!ctx)throw new Error("사진 처리를 지원하지 않습니다.");
 ctx.drawImage(img,0,0,canvas.width,canvas.height);const data=ctx.getImageData(0,0,canvas.width,canvas.height);removeEdgeBackground(data,tolerance);ctx.putImageData(data,0,0);
 for(const quality of [0.85,0.7,0.55]){const result=canvas.toDataURL("image/webp",quality);if(result.startsWith("data:image/webp;")&&isLocalPhoto(result))return result;}
 const result=canvas.toDataURL("image/png");if(isLocalPhoto(result))return result;
 throw new Error("투명 사진의 용량이 너무 커요. 더 작은 사진으로 다시 시도해 주세요.");
}
