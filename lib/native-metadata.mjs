// Native-shell details are optional decoration. They must never delay or reject
// a successful server response (including progress saves and recording uploads).
export function createNativeMetadataMerge(readStatus,{timeoutMs=1000,refreshMs=30000}={}){
 let status=null,pending=null,lastStarted=-Infinity;
 return function merge(data,native){
  if(!native||!data?.state||typeof data.aiReady!=='boolean')return data;
  if(!pending&&Date.now()-lastStarted>=refreshMs){
   const token={};pending=token;lastStarted=Date.now();
   const timer=setTimeout(()=>{if(pending===token)pending=null;},timeoutMs);
   Promise.resolve().then(readStatus).then(value=>{
    // Ignore a reply arriving after timeout or after a newer request began.
    if(pending===token&&value&&typeof value==='object'&&!Array.isArray(value))status=value;
   }).catch(()=>{}).finally(()=>{clearTimeout(timer);if(pending===token)pending=null;});
  }
  return {...data,nativeConnection:status||{mode:'demo-host',platform:'native',metadataAvailable:false}};
 };
}
