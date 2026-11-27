import {identity,load,bootstrap,json,AppError,bindings} from '@/lib/server';
import type {ActiveSession,NextTask} from '@/lib/types';
import {nextTask} from '@/lib/flow.mjs';
import {advanceSimulation,ownsRecording} from '@/lib/simulation.mjs';
import {canRecoverRecording,endRecoveredPractice} from '@/lib/recording-recovery.mjs';
import {baseResponseSeconds} from '@/lib/timing.mjs';
import {maxRecordingBytes} from '@/lib/upload-limits.mjs';

export const dynamic='force-dynamic';
const partSize=6*1024*1024;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
type Ticket={recordingId:string;kind:'case'|'drill';duration:number;mime:string;size:number;technicalNote:string;recoverInterrupted:boolean;endInterruptedPractice:boolean;uploaderOwner:string;exerciseId:string;attempt:number;key:string;uploadId:string;expiresAt:number};
type Loaded=Awaited<ReturnType<typeof load>>;

function fail(e:unknown){return json({error:e instanceof AppError?e.message:'The recording upload did not finish. Your device copy is retained; retry this upload.'},e instanceof AppError?e.status:503);}
function windowOwner(req:Request){const owner=req.headers.get('x-mmi-recorder');if(!owner||!uuid.test(owner))throw new AppError(400,'Reload your studio before saving this recording.');return owner;}
function ticketKey(userId:string,token:string){if(!uuid.test(token))throw new AppError(400,'This upload identifier is not valid.');return `upload-tickets/${userId}/${token}.json`;}
function receiptKey(userId:string,token:string,part:number){return `upload-tickets/${userId}/${token}/${part}.json`;}
function validPart(ticket:Ticket,part:number){const count=Math.ceil(ticket.size/partSize);if(!Number.isInteger(part)||part<1||part>count)throw new AppError(400,'This upload part number is not valid.');return part;}
async function savedReceipt(userId:string,token:string,part:number){const object=await bindings().BUCKET.get(receiptKey(userId,token,part));return object?await object.json<R2UploadedPart>():null;}
async function ticketFor(userId:string,token:string,owner:string){
 const object=await bindings().BUCKET.get(ticketKey(userId,token));if(!object)throw new AppError(404,'This upload session is no longer available. Retry from your device copy.');
 const ticket=await object.json<Ticket>();
 if(ticket.uploaderOwner!==owner)throw new AppError(409,'Continue this upload in the window that started it.');
 if(ticket.expiresAt<=Date.now())throw new AppError(410,'This upload session expired. Start another upload from your retained device copy.');
 return ticket;
}
function priorAttempt(loaded:Loaded,id:string){
 const prior=loaded.attempts.find(a=>a.id===id);
 if(prior&&!prior.audio_key)throw new AppError(409,'This recording opportunity was already closed. Keep your recovery file on this device.');
 return prior;
}
function currentRecording(loaded:Loaded,metadata:Pick<Ticket,'recordingId'|'kind'|'duration'|'recoverInterrupted'|'endInterruptedPractice'>,owner:string){
 const {state:s,attempts}=loaded,next=nextTask(s,attempts) as NextTask,drill=metadata.kind==='drill';
 if(drill&&!(next.kind==='drill'&&next.id.startsWith('S')))throw new AppError(409,'This speaking drill is not currently assigned.');
 const active:(ActiveSession|null)=drill?{id:next.id,attempt:attempts.filter(a=>a.exercise_id===next.id).length+1,recordingId:metadata.recordingId}:s.active;
 if(!active||active.recordingId!==metadata.recordingId)throw new AppError(409,'The active recording changed. Keep your device copy and refresh before continuing.');
 const recovering=!drill&&canRecoverRecording(active,owner,metadata.recordingId,metadata.recoverInterrupted);
 if(!drill&&!ownsRecording(active,owner)&&!recovering)throw new AppError(409,'This recording belongs to another live window. Finish and save it there.');
 if(recovering&&active.simulationId&&!metadata.endInterruptedPractice)throw new AppError(400,'Recover the recording and end this interrupted circuit before starting another run.');
 if(!Number.isFinite(metadata.duration)||metadata.duration<0||metadata.duration>(drill?80:(active.responseSeconds??baseResponseSeconds)+5))throw new AppError(400,'The recording duration does not fit this task. Keep the file and use technical recovery.');
 return active;
}
function checkPinned(active:ActiveSession,ticket:Ticket){if(active.id!==ticket.exerciseId||active.attempt!==ticket.attempt)throw new AppError(409,'This upload no longer matches the current recording opportunity. Keep your local copy.');}

// Each request is bounded before materialization; no whole recording passes
// through multipart form parsing or the native browser's large-Blob POST path.
async function boundedBytes(req:Request,limit:number,exact?:number){
 const length=req.headers.get('content-length');if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit||(exact!==undefined&&Number(length)!==exact)))throw new AppError(413,'This upload part does not have the expected size. Retry the part.');
 if(!req.body)throw new AppError(400,'This upload part is empty.');
 const reader=req.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw new AppError(413,'This upload part exceeds the allowed size.');chunks.push(value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 if(exact!==undefined&&size!==exact)throw new AppError(400,'This upload part was incomplete. Retry the part.');
 const data=new Uint8Array(size);let offset=0;for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.byteLength;}return data;
}
async function requestJson(req:Request){try{return JSON.parse(new TextDecoder().decode(await boundedBytes(req,32768)));}catch(e){if(e instanceof AppError)throw e;throw new AppError(400,'The upload request could not be read.');}}

export async function PUT(req:Request){try{
 const user=await identity(req),owner=windowOwner(req),url=new URL(req.url),token=url.searchParams.get('uploadToken')||'',part=Number(url.searchParams.get('part'));
 const ticket=await ticketFor(user.userId,token,owner),loaded=await load(user.userId);
 if(priorAttempt(loaded,ticket.recordingId))throw new AppError(409,'This recording is already saved. Finish this upload to refresh your progress.');
 checkPinned(currentRecording(loaded,ticket,owner),ticket);
 validPart(ticket,part);
 const expected=Math.min(partSize,ticket.size-(part-1)*partSize),bytes=await boundedBytes(req,partSize,expected);
 const prior=await savedReceipt(user.userId,token,part);if(prior)return json(prior);
 const result=await bindings().BUCKET.resumeMultipartUpload(ticket.key,ticket.uploadId).uploadPart(part,bytes);
 await bindings().BUCKET.put(receiptKey(user.userId,token,part),JSON.stringify({partNumber:result.partNumber,etag:result.etag}),{httpMetadata:{contentType:'application/json'}});
 return json({partNumber:result.partNumber,etag:result.etag});
 }catch(e){return fail(e);}}

export async function POST(req:Request){try{
 const user=await identity(req),owner=windowOwner(req),body=await requestJson(req);
 if(body.action==='init'){
  if(typeof body.recordingId!=='string'||!uuid.test(body.recordingId))throw new AppError(400,'This recording identifier is not valid.');
  const loaded=await load(user.userId);
  if(priorAttempt(loaded,body.recordingId))return json({alreadySaved:true,data:await bootstrap(user.userId,owner)});
  if(body.kind!==undefined&&body.kind!=='case'&&body.kind!=='drill')throw new AppError(400,'Choose a supported recording kind.');
  const metadata={recordingId:body.recordingId,kind:body.kind==='drill'?'drill' as const:'case' as const,duration:Number(body.duration),mime:String(body.mime||''),size:Number(body.size),technicalNote:String(body.technicalNote||'').slice(0,2000),recoverInterrupted:body.recoverInterrupted===true,endInterruptedPractice:body.endInterruptedPractice===true};
  if(!Number.isInteger(metadata.size)||metadata.size<100||metadata.size>maxRecordingBytes)throw new AppError(400,'Choose a nonempty recording no larger than 64 MiB.');
  if(!/^(audio\/(webm|mp4|mpeg|mp3|wav|x-wav|ogg|aac|x-m4a)|video\/(webm|mp4))(?:;[^\r\n]*)?$/.test(metadata.mime)||metadata.mime.length>200)throw new AppError(400,'Use a supported audio or video recording.');
  const active=currentRecording(loaded,metadata,owner),token=crypto.randomUUID(),key=`recordings/${user.userId}/${metadata.recordingId}/${token}`;
  const upload=await bindings().BUCKET.createMultipartUpload(key,{httpMetadata:{contentType:metadata.mime}});
  const ticket:Ticket={...metadata,uploaderOwner:owner,exerciseId:active.id??'',attempt:active.attempt??0,key,uploadId:upload.uploadId,expiresAt:Date.now()+86400000};
  try{await bindings().BUCKET.put(ticketKey(user.userId,token),JSON.stringify(ticket),{httpMetadata:{contentType:'application/json'}});}catch(e){await upload.abort().catch(()=>{});throw e;}
  return json({uploadToken:token,partSize});
 }
 if(body.action==='part-status'){
  const token=String(body.uploadToken||''),ticket=await ticketFor(user.userId,token,owner),loaded=await load(user.userId);
  if(priorAttempt(loaded,ticket.recordingId))return json({alreadySaved:true,data:await bootstrap(user.userId,owner)});
  checkPinned(currentRecording(loaded,ticket,owner),ticket);
  const part=validPart(ticket,Number(body.partNumber));
  return json(await savedReceipt(user.userId,token,part)||{pending:true});
 }
 if(body.action!=='complete')throw new AppError(400,'Choose a supported upload action.');
 const token=String(body.uploadToken||''),ticket=await ticketFor(user.userId,token,owner),loaded=await load(user.userId);
 if(priorAttempt(loaded,ticket.recordingId))return json(await bootstrap(user.userId,owner));
 const active=currentRecording(loaded,ticket,owner);checkPinned(active,ticket);
 const count=Math.ceil(ticket.size/partSize);
 if(!Array.isArray(body.parts)||body.parts.length!==count||body.parts.some((part:{partNumber:number;etag:string},i:number)=>!part||part.partNumber!==i+1||typeof part.etag!=='string'||!part.etag||part.etag.length>256))throw new AppError(400,'Upload every recording part in order before completing.');
 const bucket=bindings().BUCKET;
 let object=await bucket.head(ticket.key);
 if(!object){await bucket.resumeMultipartUpload(ticket.key,ticket.uploadId).complete(body.parts.map((part:{partNumber:number;etag:string})=>({partNumber:part.partNumber,etag:part.etag})));object=await bucket.head(ticket.key);}
 if(!object||object.size!==ticket.size)throw new AppError(409,'The saved upload is incomplete. Your device copy is retained; start the upload again.');
 const {state:s,revision}=loaded,drill=ticket.kind==='drill',now=Date.now();
 if(!drill){advanceSimulation(s,active);endRecoveredPractice(s,active,ticket.endInterruptedPractice);s.active=null;}
 if(ticket.technicalNote)s.variations.push({at:now,exercise:active.id,kind:'recording_issue_report',note:ticket.technicalNote});
 const db=bindings().DB;
 try{
  const result=await db.batch([
   db.prepare('INSERT INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,audio_key,mime,notes,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=?)').bind(ticket.recordingId,user.userId,active.id,active.attempt,drill?'drill':'audio',Math.round(ticket.duration),ticket.key,ticket.mime,ticket.technicalNote,now,user.userId,revision),
   db.prepare('UPDATE sessions SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(s),now,user.userId,revision)
  ]);
  if(!result[0].meta.changes)throw new AppError(409,'Your progress changed while saving. The uploaded file is retained; retry completing this upload.');
 }catch(e){
  // A parallel/network retry may have committed the same attempt. Do not
  // remove its object or report a second failure if it is already saved.
  const latest=await load(user.userId);if(!priorAttempt(latest,ticket.recordingId))throw e;
 }
 return json(await bootstrap(user.userId,owner));
 }catch(e){return fail(e);}}
