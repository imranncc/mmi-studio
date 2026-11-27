import {bindings,json,AppError} from '@/lib/server';
import type {CoachJob,AttemptRecord,JobRequest} from '@/lib/types';
import {hostIdentity,validJob,completeJob,expireJobs,hostStatus,transcriptVersions} from '@/lib/bridge';
import {chatRequest} from '@/lib/coach-context';
import {syncPractice,enqueueCoach} from '@/lib/coach-work';
import {automaticJobId} from '@/lib/coach-policy.mjs';
import {fail} from '../studio/route';
export const dynamic='force-dynamic';
async function leased(id:string,lease:string){const j=await bindings().DB.prepare('SELECT * FROM coach_jobs WHERE id=? AND lease=?').bind(id||'',lease||'').first<CoachJob>();if(!j||!lease)throw new AppError(404,'No matching operation.');return j;}
export async function GET(req:Request){try{
 await hostIdentity(req);const url=new URL(req.url),j=await leased(url.searchParams.get('job')||'',req.headers.get('X-MMI-Lease')||'');
 await validJob(j);if(j.status!=='running'||(JSON.parse(j.request as string) as JobRequest).action!=='transcribe')throw new AppError(409,'No recording is available for this operation.');
 const p=JSON.parse(j.payload as string) as Record<string,unknown>,obj=await bindings().BUCKET.get(p.audioKey as string);if(!obj)throw new AppError(404,'The recording is unavailable.');
 return new Response(obj.body,{headers:{'Content-Type':(p.mime as string)||'application/octet-stream','Cache-Control':'no-store','Content-Length':String(obj.size)}});
 }catch(e){return fail(e);}}
export async function POST(req:Request){try{
 await hostIdentity(req);const raw=await req.text();if(raw.length>180000)throw new AppError(413,'The result is too large.');const b=JSON.parse(raw) as JobRequest&{status?:string;job?:string;lease?:string;text?:string;reason?:string},db=bindings().DB,now=Date.now();
 if(b.action==='heartbeat'){
  if(!['ready','limit','connecting','error'].includes(b.status??''))throw new AppError(400,'Invalid host status.');
  await db.prepare('INSERT INTO bridge_hosts(id,seen_at,status) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET seen_at=excluded.seen_at,status=excluded.status').bind(now,b.status).run();return json({ok:true});
 }
 if(b.action==='claim'){
  await expireJobs();
  const host=await hostStatus();if(!host.online)return json({job:null});
  // Continue automatic transcript/review work even after the page is closed.
  const learners=await db.prepare("SELECT user_id FROM sessions WHERE json_extract(state,'$.aiConsent')=1").all<{user_id:string}>();
  for(const learner of learners.results)await syncPractice(learner.user_id);
  const queued=await db.prepare("SELECT * FROM coach_jobs AS q WHERE status='queued' AND NOT EXISTS (SELECT 1 FROM coach_jobs AS r WHERE r.user_id=q.user_id AND r.status='running')"+(host.ready?'':" AND json_extract(request,'$.action')='transcribe'")+" ORDER BY CASE WHEN json_extract(request,'$.action')='chat' THEN 0 ELSE 1 END,created_at LIMIT 20").all<CoachJob>();
  for(let j of queued.results){
   let data:Awaited<ReturnType<typeof validJob>>;
   try{data=await validJob(j);}catch(e){await db.prepare("UPDATE coach_jobs SET status='failed',error=?,payload=NULL,updated_at=? WHERE id=? AND status='queued'").bind(e instanceof AppError?e.message:'This request is no longer available. Retry from your conversation.',Date.now(),j.id).run();continue;}
   // An attached recording must be transcribed before a chat can discuss what
   // was said. Prefer that dependency even though chats otherwise lead the queue.
   if(data.q.action==='chat'&&data.q.attempt){
    const answer=data.attempts.find((a:AttemptRecord)=>a.id===data.q.attempt);
    if(answer?.audio_key&&!answer.transcript){
     let dependency=await db.prepare("SELECT * FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')='transcribe' AND json_extract(request,'$.attempt')=? ORDER BY created_at DESC LIMIT 1").bind(j.user_id,answer.id).first<CoachJob>();
     if(!dependency){
      await enqueueCoach(j.user_id??'',data,{action:'transcribe',attempt:answer.id??'',requestId:automaticJobId('transcribe',answer.id??'')},true);
      dependency=await db.prepare('SELECT * FROM coach_jobs WHERE id=?').bind(automaticJobId('transcribe',answer.id??'')).first<CoachJob>();
     }
     if(dependency?.status==='running')continue;
     if(dependency?.status==='queued'){
      try{const permitted=await validJob(dependency);j=dependency;data=permitted;}
      catch(e){await db.prepare("UPDATE coach_jobs SET status='failed',error=?,payload=NULL,updated_at=? WHERE id=? AND status='queued'").bind(e instanceof AppError?e.message:'The transcription request changed. Retry it from the conversation.',Date.now(),dependency.id).run();}
     }
    }
   }
   let work:Record<string,unknown>=JSON.parse(j.payload as string) as Record<string,unknown>,request=data.q;
   if(request.action==='chat'){
    // Build when work starts, after earlier queued replies have been saved.
    const r=await chatRequest(j.user_id??'',data.state,data.attempts,request);
    work={instructions:r.instructions,input:r.input};request={...request,sources:r.sources,transcriptVersions:await transcriptVersions(data.state,data.attempts)};
   }
   const lease=crypto.randomUUID();let claimed;
   try{claimed=await db.prepare("UPDATE coach_jobs SET status='running',lease=?,updated_at=?,payload=?,request=? WHERE id=? AND status='queued' AND NOT EXISTS (SELECT 1 FROM coach_jobs WHERE user_id=? AND status='running') AND EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=?)").bind(lease,Date.now(),JSON.stringify(work),JSON.stringify(request),j.id,j.user_id,j.user_id,data.revision).run();}catch{return json({job:null});}
   if(!claimed.meta.changes)continue;
   return json({job:{id:j.id,lease,action:request.action,work}});
  }
  return json({job:null});
 }
 const j=await leased(b.job??'',b.lease??'');
 if(b.action==='complete'){
  try{return json(await completeJob(j,b.text??''));}
  catch(e){
   // A rejected stale result is terminal. Do not leave a "running" row blocking
   // the next question until its timeout after the host discards that result.
   if(e instanceof AppError&&[400,409].includes(e.status))await db.prepare("UPDATE coach_jobs SET status='failed',error=?,payload=NULL,updated_at=? WHERE id=? AND lease=? AND status='running'").bind(e.message,Date.now(),j.id,j.lease).run();
   throw e;
  }
 }
 if(b.action==='fail'){await db.prepare("UPDATE coach_jobs SET status='failed',error=?,payload=NULL,updated_at=? WHERE id=? AND lease=? AND status='running'").bind(b.reason==='limit'?'Tutor capacity is unavailable. No paid fallback was used.':'The Mac could not finish this request. Your saved question and recording are safe. Retry from your conversation.',now,j.id,j.lease).run();return json({ok:true});}
 throw new AppError(400,'Unsupported host operation.');
 }catch(e){return fail(e);}}
