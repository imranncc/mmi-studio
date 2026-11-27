import {bindings,AppError,caseFor,load} from './server';
import {feedbackOpen,protectedNow,baselineDone} from './flow.mjs';
import {chatRequest,feedbackRequest} from './coach-context';
import {coachPolicy,automaticJobId} from './coach-policy.mjs';
import {expireJobs,hostStatus} from './bridge';
import type {CoachJob,StudioState,AttemptRecord,JobRequest} from './types';

export function jobAcknowledgement(job:CoachJob){return {jobId:job.id,job:job.id,status:job.status,...(job.error?{error:job.error}:{}),...(job.result?{result:JSON.parse(job.result)}:{})};}
export async function enqueueCoach(userId:string,data:{state:StudioState;attempts:AttemptRecord[];revision:number},b:JobRequest&{requestId?:string},automatic=false){
 const {state:s,attempts,revision}=data,db=bindings().DB;
 const fingerprint=JSON.stringify({action:b.action,message:b.message,attempt:b.attempt,profileId:b.profileId,lessonId:b.lessonId});
 const prior=await db.prepare('SELECT * FROM coach_jobs WHERE id=? AND user_id=?').bind(b.requestId??'',userId).first<CoachJob>();
 if(prior){if(prior.fingerprint!==fingerprint)throw new AppError(409,'This request ID belongs to a different operation.');return jobAcknowledgement(prior);}
 if(!s.aiConsent||protectedNow(s,attempts))throw new AppError(423,'The tutor stays quiet during protected attempts.');
 const host=await hostStatus();
 if(!host.online||b.action!=='transcribe'&&!host.ready)throw new AppError(503,host.status==='limit'?'Tutor capacity is unavailable. Tutoring is paused; no paid fallback is used.':'Your Mac tutor is offline or reconnecting. Keep the Mac awake and online, then retry.');
 let stored:Record<string,unknown>,work:Record<string,unknown>;
 if(b.action==='chat'){
  const recent=await db.prepare("SELECT COUNT(*) AS n FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')='chat' AND created_at>?").bind(userId,Date.now()-60000).first<{n:number}>();
  if((recent?.n??0)>=12)throw new AppError(429,'Give the tutor a moment before sending more messages.');
  const backlog=await db.prepare("SELECT COUNT(*) AS n FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')='chat' AND status IN ('queued','running')").bind(userId).first<{n:number}>();
  if((backlog?.n??0)>=4)throw new AppError(429,'Four questions are already waiting for your tutor. Let it answer before adding another.');
  const r=await chatRequest(userId,s,attempts,b);
  stored={action:b.action,message:r.message,sources:r.sources,attempt:b.attempt||null,lessonId:b.lessonId||null,profileId:b.profileId||null};
  work={instructions:r.instructions,input:r.input};
 }else{
  const a=attempts.find((a:AttemptRecord)=>a.id===b.attempt);
  if(!a||!feedbackOpen(s,attempts,a))throw new AppError(423,'This response is not ready for feedback.');
  stored={action:b.action,attempt:a.id,originalTranscript:a.transcript};
  if(b.action==='transcribe'){
   if(a.transcript)return {status:'done',result:{transcript:a.transcript}};
   if(!a.audio_key)throw new AppError(404,'No saved recording was found.');
   work={audioKey:a.audio_key,mime:a.mime};
  }else{
   if(!a.transcript)throw new AppError(400,'Transcribe the recording first.');
   if(a.feedback)return {status:'done',result:{feedback:JSON.parse(a.feedback as string)}};
   work=feedbackRequest(a,{feedbackOpen:true,baselineComplete:baselineDone(attempts),protectedRecordingActive:false,exerciseId:a.exercise_id});
  }
  const duplicate=await db.prepare("SELECT id FROM coach_jobs WHERE user_id=? AND status IN ('queued','running') AND json_extract(request,'$.action')=? AND json_extract(request,'$.attempt')=?").bind(userId,b.action,a.id).first<{id:string}>();
  if(duplicate)throw new AppError(409,'This recording is already being processed. Its status is in your conversation.');
 }
 stored={...stored,policy:coachPolicy(s),automatic};
 const now=Date.now(),guard='EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=?)';
 const writes=[db.prepare(`INSERT OR IGNORE INTO coach_jobs(id,user_id,request,payload,fingerprint,state_revision,status,created_at,updated_at) SELECT ?,?,?,?,?,?,'queued',?,? WHERE ${guard}`).bind(b.requestId,userId,JSON.stringify(stored),JSON.stringify(work),fingerprint,revision,now,now,userId,revision)];
 if(b.action==='chat')writes.push(db.prepare("INSERT OR IGNORE INTO messages(id,user_id,role,content,created_at) SELECT ?,?,'user',?,? WHERE EXISTS (SELECT 1 FROM coach_jobs WHERE id=? AND user_id=?)").bind(b.requestId+':user',userId,stored.message,now,b.requestId,userId));
 const results=await db.batch(writes);
 if(!results[0].meta.changes){const raced=await db.prepare('SELECT * FROM coach_jobs WHERE id=? AND user_id=?').bind(b.requestId??'',userId).first<CoachJob>();if(raced){if(raced.fingerprint!==fingerprint)throw new AppError(409,'This request ID belongs to a different operation.');return jobAcknowledgement(raced);}throw new AppError(409,'Your progress changed while sending. Your draft is safe; send it again.');}
 return {jobId:b.requestId,job:b.requestId,status:'queued'};
}

// One automatic operation at a time keeps explicit conversation responsive.
// Deterministic IDs preserve failures for an explicit learner retry rather than
// silently retrying a failed model request at every browser/host poll.
export async function syncPractice(userId:string){
 await expireJobs(userId);
 const db=bindings().DB,data=await load(userId),{state,attempts}=data;
 if(!state.aiConsent||protectedNow(state,attempts))return 0;
 const active=await db.prepare("SELECT id FROM coach_jobs WHERE user_id=? AND status IN ('queued','running') LIMIT 1").bind(userId).first<{id:string}>();
 if(active)return 0;
 const host=await hostStatus();if(!host.online)return 0;
 for(const a of attempts){
  if(!a.audio_key||!feedbackOpen(state,attempts,a))continue;
  const action=!a.transcript?'transcribe':!a.feedback&&caseFor(a.exercise_id)?.contract?'feedback':null;
  if(!action||action==='feedback'&&!host.ready)continue;
  const id=automaticJobId(action,a.id),prior=await db.prepare('SELECT id FROM coach_jobs WHERE id=?').bind(id).first<{id:string}>();
  if(prior)continue;
  // A prior manual failure must also stay visible, not be retried automatically.
  const tried=await db.prepare("SELECT id FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')=? AND json_extract(request,'$.attempt')=? LIMIT 1").bind(userId,action,a.id).first<{id:string}>();
  if(tried)continue;
  try{await enqueueCoach(userId,data,{action,attempt:a.id,requestId:id},true);return 1;}catch(e){if(e instanceof AppError&&[409,423,503].includes(e.status))return 0;throw e;}
 }
 return 0;
}
