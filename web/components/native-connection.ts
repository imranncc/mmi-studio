type NativeStatus={connected:boolean;account?:string;model?:string;platform:string};
declare global {interface Window {mmiNative?:{call:<T=unknown>(body:Record<string,unknown>)=>Promise<T>};}}
export const isNative=()=>typeof window!=='undefined'&&!!window.mmiNative;
export async function nativeStatus():Promise<NativeStatus|null>{return isNative()?window.mmiNative!.call<NativeStatus>({method:'status'}):null;}
export async function openNativeSettings(){if(isNative())await window.mmiNative!.call({method:'settings'});}
