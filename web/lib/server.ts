import {hostStatus} from './bridge';
import { env } from 'cloudflare:workers';
import { demoLearner } from '@/app/demo-auth';
import packData from './pack-data.json';
import {simulationCases} from './simulation-cases';
import {ownsRecording,simulationRunning} from './simulation.mjs';
import { initialState, feedbackOpen, learningOpen, nextTask, exitResult, exitRecorded, baselineDone, protectedNow } from './flow.mjs';
import type {AttemptRecord,Lesson,Drill,ProfileEntry,StudioState,PublicAttempt,PackData,NextTask,Variation} from './types';
export const pack=packData as PackData;
export const caseFor=(id:string|undefined)=>pack.cases[id||'']||simulationCases[id||''];
export const bindings=()=>env as unknown as {DB:D1Database;BUCKET:R2Bucket;MMI_HOST_SECRET_SHA256?:string};
export class AppError extends Error{constructor(public status:number,message:string){super(message);}}
export const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
export async function identity(req?:Request){
 if(req&&req.method!=='GET'&&req.headers.get('origin')&&req.headers.get('origin')!==new URL(req.url).origin)throw new AppError(403,'This action must come from your studio.');
 const user=await demoLearner();if(!user)throw new AppError(401,'Sign in to your private studio.');return user;
}
export async function load(userId:string):Promise<{state:StudioState;revision:number;attempts:AttemptRecord[]}>{
 const db=bindings().DB;if(!db)throw new AppError(503,'Your private storage is not ready yet.');
 const row=await db.prepare('SELECT state, revision FROM sessions WHERE user_id=?').bind(userId).first<{state:string;revision:number}>();
 const result=await db.prepare('SELECT * FROM attempts WHERE user_id=? ORDER BY created_at').bind(userId).all<AttemptRecord>();
 return {state:(row?{...initialState(),...JSON.parse(row.state)}:initialState()) as StudioState,revision:row?.revision??-1,attempts:result.results};
}
export async function save(userId:string,state:StudioState,revision:number){
 const db=bindings().DB;
 if(revision===-1){try{await db.prepare('INSERT INTO sessions(user_id,state,revision,updated_at) VALUES (?,?,0,?)').bind(userId,JSON.stringify(state),Date.now()).run();}catch{throw new AppError(409,'Your progress changed in another window. Refresh and try again.');}}
 else{const r=await db.prepare('UPDATE sessions SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(state),Date.now(),userId,revision).run();if(!r.meta.changes)throw new AppError(409,'Your progress changed in another window. Refresh and try again.');}
}
export function publicAttempt(s:StudioState,attempts:AttemptRecord[],a:AttemptRecord):PublicAttempt{
 const open=feedbackOpen(s,attempts,a);return {...a,user_id:undefined,audio_key:undefined,transcript:open?a.transcript:null,feedback:open&&a.feedback?JSON.parse(a.feedback as string):null,human_rating:open&&a.human_rating?(typeof a.human_rating==='string'?JSON.parse(a.human_rating):a.human_rating):null,notes:open||a.mode==='technical_loss'?a.notes:null,reviewOpen:open,playbackOpen:open||(!s.active&&!simulationRunning(s)&&s.exitStarted&&exitRecorded(attempts))};
}
export async function bootstrap(userId:string,owner:string|null=null){
 const {state:s,attempts,revision}=await load(userId);const next=nextTask(s,attempts) as NextTask;
 if(next.kind==='lesson')next.lesson=pack.lessons.find((l:Lesson)=>l.id===next.id);
 if(next.kind==='drill'){const d=pack.drills.find((d:Drill)=>d.id===next.id);next.drill={...(d??{}),check:s.drills[next.id]?.note?d?.check:undefined} as Drill;}
 if(next.kind==='case'&&s.active)next.prompt=caseFor(s.active.id).prompt;
 const host=await hostStatus();
 const teach=learningOpen(s,attempts);
 const protectedState=protectedNow(s,attempts);
 const visibleState=protectedState?{...s,drills:{},recall:{},focus:'',corrections:{},hiddenProfiles:[],variations:s.variations.filter((v:Variation)=>v.kind==='technical_loss'||v.kind==='recording_issue_report')}:s;
 if(visibleState.active){const {recorderOwner,...active}=visibleState.active; /* eslint-disable-line @typescript-eslint/no-unused-vars -- recorderOwner is stripped to avoid leaking the owner id */visibleState.active={...active,ownedByThisWindow:ownsRecording(s.active,owner)};}
 if(visibleState.rehearsal){const {recorderOwner,...rehearsal}=visibleState.rehearsal; /* eslint-disable-line @typescript-eslint/no-unused-vars -- recorderOwner is stripped to avoid leaking the owner id */visibleState.rehearsal={...rehearsal,ownedByThisWindow:ownsRecording(s.rehearsal,owner)};}
 return {serverTime:Date.now(),state:visibleState,revision,next,attempts:attempts.map(a=>publicAttempt(s,attempts,a)),profiles:teach?pack.profiles:[],lessons:teach?pack.lessons:pack.lessons.filter((l:Lesson)=>l.id==='L00'),memory:teach?pack.memory:null,schedule:pack.schedule,counts:pack.counts,aiReady:host.ready,host,learningOpen:teach,baselineDone:baselineDone(attempts),exitResult:exitResult(s,attempts),version:pack.version};
}
export function findPersonal(query:string,hidden:string[]=[]){
 const words=query.toLowerCase().split(/[^a-z0-9]+/).filter(w=>w.length>3);
 return pack.profiles.filter((p:ProfileEntry)=>!hidden.includes(p.id)&&p.kind!=='sources').map((p:ProfileEntry)=>({p,score:words.reduce((n:number,w:string)=>n+((p.title+' '+(p.tags??[]).join(' ')+' '+pack.documents[p.id].body.slice(0,7000)).toLowerCase().includes(w)?1:0),0)})).filter((x)=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,3).map((x)=>({id:x.p.id,title:x.p.title,body:pack.documents[x.p.id].body.slice(0,18000)}));
}