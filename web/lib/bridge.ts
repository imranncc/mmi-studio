import {bindings,load,AppError} from './server';
import {protectedNow,feedbackOpen} from './flow.mjs';
import {parseContentFeedback} from './native-policy.mjs';
import {policyMatches,publicCoachJob} from './coach-policy.mjs';
import type {CoachJob,StudioState,AttemptRecord,ChatMessage,HostStatusRow,JobRequest} from './types';
export const JOB_LIFETIME=15*60_000;
export const QUEUE_LIFETIME=24*60*60_000;
export const jobExpired=(job:CoachJob,now=Date.now())=>job.status==='running'?now-(job.updated_at??0)>JOB_LIFETIME:now-(job.created_at??0)>QUEUE_LIFETIME;
async function textVersion(text:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function transcriptVersions(state:StudioState,attempts:AttemptRecord[]){
 const versions:Record<string,string>={};for(const a of attempts)if(a.transcript&&feedbackOpen(state,attempts,a))versions[a.id]=await textVersion(a.transcript);return versions;
}
export async function hostStatus(){
 const h=await bindings().DB.prepare('SELECT seen_at,status FROM bridge_hosts WHERE id=1').first<HostStatusRow>();
 const online=!!h&&Date.now()-(h.seen_at??0)<45_000;
 return {online,ready:online&&h?.status==='ready',status:online?(h?.status??'offline'):'offline',seenAt:h?.seen_at??null,provider:'Configured tutor',billing:'Depends on host configuration'};
}
export async function owner(user:{userId:string}){
 if(!['demo-1','demo-2'].includes(user.userId))throw new AppError(403,'A demo learner is required.');
}
export async function hostIdentity(req:Request){
 if(req.headers.get('origin'))throw new AppError(403,'This connection is reserved for your Mac tutor host.');
 const secret=req.headers.get('X-MMI-Host')||'';
 if(!bindings().MMI_HOST_SECRET_SHA256||secret.length<32||secret.length>256)throw new AppError(401,'The Mac host is not connected.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(secret)))).map(b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==bindings().MMI_HOST_SECRET_SHA256)throw new AppError(401,'The Mac host is not connected.');
}
export async function expireJobs(userId?:string){
 const query="UPDATE coach_jobs SET status='failed',error='This request timed out. Your saved work is safe. Retry when you are ready.',payload=NULL,updated_at=? WHERE ((status='queued' AND created_at<?) OR (status='running' AND updated_at<?))"+(userId?' AND user_id=?':'');
 const args:(string|number)[]=[Date.now(),Date.now()-QUEUE_LIFETIME,Date.now()-JOB_LIFETIME];if(userId)args.push(userId);
 await bindings().DB.prepare(query).bind(...args).run();
}
export async function coachJobs(userId:string,activeOnly=false){
 await expireJobs(userId);
 const rows=await bindings().DB.prepare("SELECT * FROM coach_jobs WHERE user_id=?"+(activeOnly?" AND status IN ('queued','running')":"")+" ORDER BY created_at DESC LIMIT 200").bind(userId).all<CoachJob>();
 return rows.results.reverse().map(publicCoachJob);
}
export async function conversationMessages(userId:string){
 const db=bindings().DB;
 const [rows,jobs]=await Promise.all([
  db.prepare('SELECT id,role,content,created_at FROM messages WHERE user_id=? ORDER BY created_at,id').bind(userId).all<ChatMessage>(),
  db.prepare("SELECT * FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')='chat' ORDER BY created_at").bind(userId).all<CoachJob>(),
 ]);
 const messages:ChatMessage[]=rows.results,byId=new Map(messages.map(m=>[m.id,m]));
 for(const row of jobs.results){const job=publicCoachJob(row),id=job.id+':user',saved=byId.get(id);if(saved){saved.jobId=job.id;saved.status=job.status;}else if(job.status!=='done'){
   // The previous release wrote both messages only at completion. Keep any
   // interrupted legacy question visible without inventing an assistant reply.
   messages.push({id,role:'user',content:job.message,created_at:job.createdAt,jobId:job.id,status:job.status});
 }}
 return messages.sort((a,b)=>a.created_at-b.created_at||a.id.localeCompare(b.id));
}
export async function validJob(job:CoachJob){
 if(!job||jobExpired(job))throw new AppError(409,'This request expired. Your recording is safe; retry the operation.');
 const data=await load(job.user_id??''),q=JSON.parse(job.request as string) as JobRequest;
 if(!data.state.aiConsent||protectedNow(data.state,data.attempts)||!policyMatches(q,data.state,data.revision,job.state_revision))throw new AppError(409,'Your privacy settings or independent-practice stage changed. Retry after this recording block.');
 if(q.action!=='chat'){
  const a=data.attempts.find(a=>a.id===q.attempt);
  if(!a||!feedbackOpen(data.state,data.attempts,a)||a.transcript!==q.originalTranscript)throw new AppError(409,'This response changed while the request was running.');
 }else{
  if(q.attempt){const a=data.attempts.find(a=>a.id===q.attempt);if(!a||!feedbackOpen(data.state,data.attempts,a))throw new AppError(409,'The attached response is no longer available to the tutor.');}
  for(const [id,version]of Object.entries(q.transcriptVersions||{})){const a=data.attempts.find(a=>a.id===id);if(!a?.transcript||!feedbackOpen(data.state,data.attempts,a)||await textVersion(a.transcript)!==version)throw new AppError(409,'A transcript used by this reply changed. Retry with its current wording.');}
 }
 return {...data,q};
}
export async function completeJob(job:CoachJob,text:string,retries=0):Promise<unknown>{
 if(job.status==='done')return typeof job.result==='string'?JSON.parse(job.result):job.result;
 if(job.status!=='running')throw new AppError(409,'This operation is no longer running.');
 const {q,attempts,revision}=await validJob(job);
 if(typeof text!=='string'||!text.trim()||text.length>120000)throw new AppError(400,'The Mac returned an incomplete response.');
 const db=bindings().DB,now=Date.now(),key=crypto.randomUUID();let result:unknown,extra='',extraArgs:(string|number|null)[]=[];const writes:unknown[]=[];
 const guard="EXISTS (SELECT 1 FROM coach_jobs WHERE id=? AND completion_key=?) AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=? AND json_extract(state,'$.aiConsent')=1)";
 const args=[job.id,key,job.user_id,revision];
 if(q.action==='chat'){
  result={text,sources:q.sources,provider:'Configured tutor'};
  writes.push(db.prepare(`INSERT OR IGNORE INTO messages(id,user_id,role,content,created_at) SELECT ?,?,?,?,? WHERE ${guard}`).bind(job.id+':user',job.user_id,'user',q.message,job.created_at,...args));
  writes.push(db.prepare(`INSERT OR IGNORE INTO messages(id,user_id,role,content,created_at) SELECT ?,?,?,?,? WHERE ${guard}`).bind(job.id+':assistant',job.user_id,'assistant',text,now,...args));
 }else{
  const a=attempts.find(a=>a.id===q.attempt)!;
  const column=q.action==='transcribe'?'transcript':'feedback';
  let value=text;
  if(q.action==='feedback'){
   try{value=JSON.stringify(parseContentFeedback(text,a.transcript,'Configured tutor'));}
   catch{throw new AppError(400,'The reviewer did not return feedback grounded in your transcript. No rating was saved. Retry the content review.');}
  }
  result=q.action==='transcribe'?{transcript:text}:{feedback:JSON.parse(value)};
  extra=` AND EXISTS (SELECT 1 FROM attempts WHERE id=? AND user_id=? AND ${column} IS NULL AND transcript IS ?)`;extraArgs=[a.id,job.user_id??'',q.originalTranscript??null];
  writes.push(db.prepare(`UPDATE attempts SET ${column}=? WHERE id=? AND user_id=? AND ${column} IS NULL AND ${guard}`).bind(value,a.id,job.user_id,...args));
 }
 const results=await db.batch([db.prepare("UPDATE coach_jobs SET status='done',result=?,completion_key=?,updated_at=?,payload=NULL WHERE id=? AND status='running' AND lease=? AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=? AND json_extract(state,'$.aiConsent')=1)"+extra).bind(JSON.stringify(result),key,now,job.id,job.lease,job.user_id,revision,...extraArgs),...writes as D1PreparedStatement[]]);
 if(!results[0].meta.changes){
  const saved=await db.prepare('SELECT * FROM coach_jobs WHERE id=?').bind(job.id).first<CoachJob>();
  if(saved?.result)return typeof saved.result==='string'?JSON.parse(saved.result):saved.result;
  // A harmless lesson save may race the transaction. Revalidate privacy and
  // source snapshots before trying a fresh current revision; never replay AI.
  if(saved?.status==='running'&&saved.lease===job.lease&&retries<2)return completeJob(saved,text,retries+1);
  throw new AppError(409,'Your progress changed before this result could be saved. Retry from the conversation.');
 }
 return result;
}