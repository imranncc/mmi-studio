type NativeStatus={connected:boolean;account?:string;model?:string;platform:string};
declare global {interface Window {mmiNative?:{call:(body:any)=>Promise<any>};}}
export const isNative=()=>typeof window!=='undefined'&&!!window.mmiNative;