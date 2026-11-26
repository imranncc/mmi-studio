import {open,rm} from 'node:fs/promises';

export const maxTranscriptionRecordingBytes=64*1024*1024;

// Stream recordings to the private temporary file rather than materializing
// the entire video in memory. Enforce the bound even without Content-Length.
export async function saveRecordingDownload(response,destination,{limit=maxTranscriptionRecordingBytes,openFile=open}={}){
 const declared=response.headers.get('content-length');
 if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit)){
  await response.body?.cancel().catch(()=>{});
  throw new Error('Recording exceeds the supported 64 MiB limit.');
 }
 if(!response.body)throw new Error('The saved recording could not be downloaded.');
 const reader=response.body.getReader();let file,created=false,total=0;
 try{
  file=await openFile(destination,'wx',0o600);created=true;
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;if(total>limit)throw new Error('Recording exceeds the supported 64 MiB limit.');
   for(let offset=0;offset<value.byteLength;){const {bytesWritten}=await file.write(value,offset,value.byteLength-offset);if(!bytesWritten)throw new Error('The recording download could not be saved.');offset+=bytesWritten;}
  }
  if(!total||(declared!==null&&Number(declared)!==total))throw new Error('The recording download was incomplete. Retry from the saved recording.');
  await file.close();file=undefined;return total;
 }catch(e){await reader.cancel().catch(()=>{});await file?.close().catch(()=>{});if(created)await rm(destination,{force:true});throw e;}
 finally{reader.releaseLock();}
}
