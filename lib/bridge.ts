import {bindings,load,AppError} from './server';
import {protectedNow,feedbackOpen} from './flow.mjs';
import {parseContentFeedback} from './native-policy.mjs';
import {policyMatches,publicCoachJob} from './coach-policy.mjs';
export const JOB_LIFETIME=15*60_000;
export const QUEUE_LIFETIME=24*60*60_000;
export const jobExpired=(job:any,now=Date.now())=>job.status==='running'?now-job.updated_at>JOB_LIFETIME:now-job.created_at>QUEUE_LIFETIME;
async function textVersion(text:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(b=>b.toString(16).padStart(2,'0')).join('');}
export async function transcriptVersions(state:any,attempts:any[]){
 const versions:Record<string,string>={};for(const a of attempts)if(a.transcript&&feedbackOpen(state,attempts,a))versions[a.id]=await textVersion(a.transcript);return versions;
}
export async function hostStatus(){
 const h:any=await bindings().DB.prepare('SELECT seen_at,status FROM bridge_hosts WHERE id=1').first();
 const online=!!h&&Date.now()-h.seen_at<45_000;
 return {online,ready:online&&h.status==='ready',status:online?h.status:'offline',seenAt:h?.seen_at??null,provider:'Configured tutor',billing:'Depends on host configuration'};
}
export async function owner(user:any){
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
 const args:any[]=[Date.now(),Date.now()-QUEUE_LIFETIME,Date.now()-JOB_LIFETIME];if(userId)args.push(userId);
 await bindings().DB.prepare(query).bind(...args).run();
}
export async function coachJobs(userId:string,activeOnly=false){
 await expireJobs(userId);
 const rows=await bindings().DB.prepare("SELECT * FROM coach_jobs WHERE user_id=?"+(activeOnly?" AND status IN ('queued','running')":"")+" ORDER BY created_at DESC LIMIT 200").bind(userId).all();
 return rows.results.reverse().map(publicCoachJob);
}
export async function conversationMessages(userId:string){
 const db=bindings().DB;
 const [rows,jobs]=await Promise.all([
  db.prepare('SELECT id,role,content,created_at FROM messages WHERE user_id=? ORDER BY created_at,id').bind(userId).all(),
  db.prepare("SELECT * FROM coach_jobs WHERE user_id=? AND json_extract(request,'$.action')='chat' ORDER BY created_at").bind(userId).all(),
 ]);
 const messages:any[]=rows.results,byId=new Map(messages.map(m=>[m.id,m]));
 for(const row of jobs.results as any[]){const job=publicCoachJob(row),id=job.id+':user',saved=byId.get(id);if(saved){saved.jobId=job.id;saved.status=job.status;}else if(job.status!=='done'){
   // The previous release wrote both messages only at completion. Keep any
   // interrupted legacy question visible without inventing an assistant reply.
   messages.push({id,role:'user',content:job.message,created_at:job.createdAt,jobId:job.id,status:job.status});
  }}
 return messages.sort((a,b)=>a.created_at-b.created_at||a.id.localeCompare(b.id));
}