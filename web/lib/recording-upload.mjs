// Keep every media request small. Raw in-memory bytes also avoid WebKit's
// disk-backed Blob/FormData serialization path when restoring a saved answer.
export async function uploadRecording({blob,...metadata},headers,onProgress=(_percent)=>{}, /* eslint-disable-line @typescript-eslint/no-unused-vars -- progress callback accepts a percentage it does not log */fetcher=fetch){
 async function request(url,init){
  for(let attempt=0;attempt<3;attempt++){
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),60000);
   try{const response=await fetcher(url,{...init,headers:{...headers,...init.headers},signal:controller.signal});let data;try{data=await response.json();}catch{throw new Error('The connection did not confirm this upload.');}if(!response.ok){const error=new Error(data.error||'The upload did not finish.');error.retryable=response.status>=500||response.status===429;throw error;}return data;
   }catch(error){if(error.retryable===false||attempt===2){const finalError=new Error(error.name==='AbortError'?'Upload timed out. Your device copy is retained; retry when connected.':error instanceof TypeError?'The connection dropped. Your recording is kept on this device; retry to save it.':error.message||'Connection lost. Your device copy is retained.');finalError.retryable=error.retryable;throw finalError;}await new Promise(resolve=>setTimeout(resolve,400*(attempt+1)));}finally{clearTimeout(timer);}
  }
 }
 const post=body=>request('/api/recording-upload',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 onProgress(0);
 const upload=await post({action:'init',...metadata,size:blob.size,mime:blob.type});
 if(upload.alreadySaved){onProgress(100);return upload.data;}
 const {uploadToken,partSize}=upload;if(!uploadToken||!Number.isInteger(partSize)||partSize<1||partSize>6*1024*1024)throw new Error('The upload service returned an invalid part size. Your recording is retained.');
 const parts=[];
 for(let offset=0;offset<blob.size;offset+=partSize){
  const bytes=await blob.slice(offset,offset+partSize).arrayBuffer();
  let part;
  try{part=await request('/api/recording-upload?uploadToken='+encodeURIComponent(uploadToken)+'&part='+(parts.length+1),{method:'PUT',headers:{'Content-Type':'application/octet-stream'},body:bytes});}
  catch(error){if(error.retryable===false)throw error;const receipt=await post({action:'part-status',uploadToken,partNumber:parts.length+1});if(receipt.alreadySaved){onProgress(100);return receipt.data;}if(receipt.pending)throw error;part=receipt;}
  if(part?.partNumber!==parts.length+1||typeof part.etag!=='string'||!part.etag)throw new Error('The server did not confirm this recording part. Your device copy is retained; retry the upload.');
  parts.push(part);onProgress(Math.min(99,Math.floor(Math.min(blob.size,offset+partSize)/blob.size*100)));
 }
 const result=await post({action:'complete',uploadToken,parts});onProgress(100);return result;
}
