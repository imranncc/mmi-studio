import { identity,load,save,bootstrap,json,AppError,pack,caseFor,bindings,publicAttempt } from '@/lib/server';
import {conversationMessages,coachJobs} from '@/lib/bridge';
import { nextTask,feedbackOpen,learningOpen,exitRecorded,exitFeedbackOpen,reserveAssignments,protectedNow,simulationStartOpen } from '@/lib/flow.mjs';
import {simulationRunning,simulationSettings,simulationIds,advanceSimulation,completeSimulationTransition,completeSimulationBreak,ownsRecording,recordingDeadline} from '@/lib/simulation.mjs';
import {basePreparationSeconds,baseResponseSeconds,defaultResponseSeconds} from '@/lib/timing.mjs';
import {boundedMultipartForm,maxRecordingBytes,UploadLimitError} from '@/lib/upload-limits.mjs';
import {canRecoverRecording,endRecoveredPractice} from '@/lib/recording-recovery.mjs';
export const dynamic='force-dynamic';
export async function GET(req:Request){try{
 const user=await identity();const u=new URL(req.url);const action=u.searchParams.get('action');const {state:s,attempts}=await load(user.userId);
 if(action==='document'){
  if(!learningOpen(s,attempts))throw new AppError(423,'Your library opens during learning, after the baseline. It stays closed during protected attempts.');
  const id=u.searchParams.get('id')||'';const doc=pack.documents[id];if(!doc)throw new AppError(404,'That document was not found.');return json(doc);
 }
 if(action==='baseline-prompts'){
  if(!learningOpen(s,attempts))throw new AppError(423,'Complete the baseline first.');return json(['B01','B02','B03'].map(id=>({id,prompt:pack.cases[id].prompt})));
 }
 if(action==='contract'){
  const a=attempts.find(a=>a.id===u.searchParams.get('attempt'));if(!a)throw new AppError(404,'Recording not found.');
  if(!feedbackOpen(s,attempts,a))throw new AppError(423,'Feedback stays closed until the assigned response stage is complete.');
  return json({contract:caseFor(a.exercise_id)?.contract,reviewer:pack.reviewer,prompt:caseFor(a.exercise_id)?.prompt,coaching:caseFor(a.exercise_id)?.coaching,source:caseFor(a.exercise_id)?.source});
 }
 if(action==='audio'){
  const a=attempts.find(a=>a.id===u.searchParams.get('attempt'));if(!a?.audio_key)throw new AppError(404,'There is no saved audio for this attempt.');
  if(!feedbackOpen(s,attempts,a)&&!(s.exitStarted&&!s.active&&!simulationRunning(s)&&exitRecorded(attempts)))throw new AppError(423,'Playback opens after the protected response block.');
  const range=req.headers.get('range');const baseHeaders={'Content-Type':a.mime||'audio/webm','Cache-Control':'private, no-store','Content-Disposition':'inline','Accept-Ranges':'bytes'};
  if(range){const meta=await bindings().BUCKET.head(a.audio_key);if(!meta)throw new AppError(404,'The recording could not be found.');const m=/^bytes=(\d*)-(\d*)$/.exec(range);if(!m||(!m[1]&&!m[2]))return new Response(null,{status:416,headers:{...baseHeaders,'Content-Range':`bytes */${meta.size}`}});const start=m[1]?Number(m[1]):Math.max(0,meta.size-Number(m[2]));const end=m[1]&&m[2]?Math.min(Number(m[2]),meta.size-1):meta.size-1;if(start>end||start>=meta.size)return new Response(null,{status:416,headers:{...baseHeaders,'Content-Range':`bytes */${meta.size}`}});const file=await bindings().BUCKET.get(a.audio_key,{range:{offset:start,length:end-start+1}});if(!file)throw new AppError(404,'The recording could not be found.');return new Response(file.body,{status:206,headers:{...baseHeaders,'Content-Range':`bytes ${start}-${end}/${meta.size}`,'Content-Length':String(end-start+1)}});}
  const file=await bindings().BUCKET.get(a.audio_key);if(!file)throw new AppError(404,'The recording could not be found.');return new Response(file.body,{headers:{...baseHeaders,'Content-Length':String(file.size)}});
 }
 if(action==='messages'){
  if(protectedNow(s,attempts))return json([]);
  return json(await conversationMessages(user.userId));
 }
 if(action==='conversation'){
  if(protectedNow(s,attempts))return json({messages:[],attempts:[],jobs:[],protected:true,serverTime:Date.now()});
  const [messages,jobs]=await Promise.all([conversationMessages(user.userId),coachJobs(user.userId)]);
  return json({messages,jobs,attempts:attempts.filter(a=>feedbackOpen(s,attempts,a)).map(a=>({...publicAttempt(s,attempts,a),prompt:caseFor(a.exercise_id)?.prompt||pack.drills.find((d:any)=>d.id===a.exercise_id)?.body,title:pack.drills.find((d:any)=>d.id===a.exercise_id)?.title||a.exercise_id})),protected:false,serverTime:Date.now()});
 }
 if(action==='export'){
  if(protectedNow(s,attempts))throw new AppError(423,'The tutor handoff is available after this protected block.');
  const exportedState=structuredClone(s);
  for(const section of [exportedState.active,exportedState.rehearsal])if(section)delete section.recorderOwner;
  return json({format:'mmi-studio-tutor-handoff-v1',exportedAt:new Date().toISOString(),curriculum:pack.version,state:exportedState,attempts:attempts.map(({audio_key,user_id,...a})=>({...a,recordingRetained:!!audio_key})),instructions:'Import as a separate app session. Do not overwrite another session without reconciling timestamps. These are actual app records; distinguish learner reports, transcript-only AI feedback and listener ratings. No future prompt or scoring contract is included.'});
 }
 return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
 }catch(e){return fail(e);}}
export function fail(e:unknown){return json({error:e instanceof AppError?e.message:'The request could not be completed. Your previously saved work is safe.'},e instanceof AppError?e.status:500);}