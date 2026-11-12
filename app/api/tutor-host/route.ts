import {bindings,json,AppError} from '@/lib/server';
import {hostIdentity,validJob,completeJob,expireJobs,hostStatus,transcriptVersions} from '@/lib/bridge';
import {chatRequest} from '@/lib/coach-context';
import {syncPractice,enqueueCoach} from '@/lib/coach-work';
import {automaticJobId} from '@/lib/coach-policy.mjs';
import {fail} from '../studio/route';
export const dynamic='force-dynamic';
async function leased(id:string,lease:string){const j:any=await bindings().DB.prepare('SELECT * FROM coach_jobs WHERE id=? AND lease=?').bind(id||'',lease||'').first();if(!j||!lease)throw new AppError(404,'No matching operation.');return j;}
export async function GET(req:Request){try{
 await hostIdentity(req);const url=new URL(req.url),j=await leased(url.searchParams.get('job')||'',req.headers.get('X-MMI-Lease')||'');
 await validJob(j);if(j.status!=='running'||JSON.parse(j.request).action!=='transcribe')throw new AppError(409,'No recording is available for this operation.');
 const p=JSON.parse(j.payload),obj=await bindings().BUCKET.get(p.audioKey);if(!obj)throw new AppError(404,'The recording is unavailable.');
 return new Response(obj.body,{headers:{'Content-Type':p.mime||'application/octet-stream','Cache-Control':'no-store','Content-Length':String(obj.size)}});
 }catch(e){return fail(e);}}