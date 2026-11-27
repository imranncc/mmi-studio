import {identity,load,bindings,json,AppError} from '@/lib/server';
import type {CoachJob} from '@/lib/types';
import {protectedNow} from '@/lib/flow.mjs';
import {owner,expireJobs,coachJobs} from '@/lib/bridge';
import {enqueueCoach,jobAcknowledgement,syncPractice} from '@/lib/coach-work';
import {fail} from '../studio/route';
export const dynamic='force-dynamic';
async function context(req:Request){const user=await identity(req);await owner(user);const data=await load(user.userId);if(!data.state.aiConsent)throw new AppError(403,'Enable AI tutoring in Settings first.');if(protectedNow(data.state,data.attempts))throw new AppError(423,'The tutor stays quiet during protected attempts and the exit test.');return {user,...data};}
export async function GET(req:Request){try{
 const {user}=await context(req),url=new URL(req.url);
 await expireJobs(user.userId);
 if(url.searchParams.has('pending')){const jobs=await coachJobs(user.userId,true);return json({pending:jobs[0]||null,jobs});}
 const job=await bindings().DB.prepare('SELECT * FROM coach_jobs WHERE id=? AND user_id=?').bind(url.searchParams.get('job')||'',user.userId).first<CoachJob>();
 if(!job)throw new AppError(404,'This request was not found.');
 return json(jobAcknowledgement(job));
 }catch(e){return fail(e);}}
export async function POST(req:Request){try{
 const {user,...data}=await context(req),raw=await req.text();if(raw.length>16000)throw new AppError(413,'The request is too large.');const b=JSON.parse(raw);
 if(b.action==='sync-practice'){const queued=await syncPractice(user.userId);return json({queued,jobs:await coachJobs(user.userId)});}
 if(!['chat','feedback','transcribe'].includes(b.action))throw new AppError(400,'Choose a supported tutoring action.');
 if(typeof b.requestId!=='string'||!/^[a-zA-Z0-9-]{20,80}$/.test(b.requestId))throw new AppError(400,'Refresh the studio before trying again.');
 await expireJobs(user.userId);
 return json(await enqueueCoach(user.userId,data,b));
 }catch(e){return fail(e);}}
