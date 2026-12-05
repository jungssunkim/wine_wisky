type Plugin = {writeFile:(args:Record<string,unknown>)=>Promise<{uri:string}>;share:(args:Record<string,unknown>)=>Promise<unknown>};
type Native = {getPlatform?:()=>string;Plugins?:{Filesystem?:Plugin;Share?:Plugin}};
function cap():Native|undefined {return (window as unknown as {Capacitor?:Native}).Capacitor;}
export function isNativeAndroid(){return cap()?.getPlatform?.()==="android";}
export async function shareBackup(filename:string,contents:string):Promise<boolean>{
 if(!isNativeAndroid())return false;
 const fs=cap()?.Plugins?.Filesystem;const share=cap()?.Plugins?.Share;
 if(!fs||!share)throw new Error("안드로이드 파일 공유 모듈을 사용할 수 없어요.");
 const saved=await fs.writeFile({path:filename,data:contents,directory:"CACHE",encoding:"utf8"});
 await share.share({title:"술장 백업",files:[saved.uri],dialogTitle:"백업 파일 보관"});
 return true;
}
