import { identity,load,save,bootstrap,json,AppError,pack,caseFor,bindings,publicAttempt } from '@/lib/server';
import {errText} from '@/lib/types';
import type {ActiveSession, Drill, NextTask, StudioBody} from '@/lib/types';
import {conversationMessages,coachJobs} from '@/lib/bridge';
import { nextTask,feedbackOpen,learningOpen,exitRecorded,reserveAssignments,protectedNow,simulationStartOpen } from '@/lib/flow.mjs';
import {simulationRunning,simulationSettings,advanceSimulation,completeSimulationTransition,completeSimulationBreak,ownsRecording,recordingDeadline} from '@/lib/simulation.mjs';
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
  return json({messages,jobs,attempts:attempts.filter(a=>feedbackOpen(s,attempts,a)).map(a=>({...publicAttempt(s,attempts,a),prompt:caseFor(a.exercise_id)?.prompt||pack.drills.find((d:Drill)=>d.id===a.exercise_id)?.body,title:pack.drills.find((d:Drill)=>d.id===a.exercise_id)?.title||a.exercise_id})),protected:false,serverTime:Date.now()});
 }
 if(action==='export'){
  if(protectedNow(s,attempts))throw new AppError(423,'The tutor handoff is available after this protected block.');
  const exportedState=structuredClone(s);
  for(const section of [exportedState.active,exportedState.rehearsal])if(section)delete section.recorderOwner;
  return json({format:'mmi-studio-tutor-handoff-v1',exportedAt:new Date().toISOString(),curriculum:pack.version,state:exportedState,attempts:attempts.map(({audio_key,user_id,...a})=> /* eslint-disable-line @typescript-eslint/no-unused-vars -- user_id is stripped from the public attempt payload */({...a,recordingRetained:!!audio_key})),instructions:'Import as a separate app session. Do not overwrite another session without reconciling timestamps. These are actual app records; distinguish learner reports, transcript-only AI feedback and listener ratings. No future prompt or scoring contract is included.'});
 }
 return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
 }catch(e){return fail(e);}}
export function fail(e:unknown){return json({error:e instanceof AppError?e.message:'The request could not be completed. Your previously saved work is safe.'},e instanceof AppError?e.status:500);}
export async function POST(req:Request){try{
 const user=await identity(req);const loaded=await load(user.userId);const {state:s,attempts,revision}=loaded;const next=nextTask(s,attempts) as NextTask;
 if(req.headers.get('content-type')?.includes('multipart/form-data')){
  let form:FormData;try{form=await boundedMultipartForm(req);}catch(e){if(e instanceof UploadLimitError)throw new AppError(413,e.message);throw new AppError(400,'The recording upload could not be read. Keep your local copy and try saving again.');}if(attempts.some(a=>a.id===String(form.get('recordingId'))))return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));const file=form.get('audio');const kind=String(form.get('kind')||'case');const isDrill=kind==='drill';const active:(ActiveSession|null)=isDrill?{id:next.id,attempt:attempts.filter(a=>a.exercise_id===next.id).length+1,recordingId:String(form.get('recordingId'))}:s.active;
  if(isDrill&&!(next.kind==='drill'&&next.id.startsWith('S')))throw new AppError(409,'This speaking drill is not currently assigned.');
  if(!active)throw new AppError(409,'No recording is currently in progress. Refresh to continue.');
  const recovering=!isDrill&&canRecoverRecording(active,req.headers.get('x-mmi-recorder'),String(form.get('recordingId')),form.get('recoverInterrupted')==='true');
  if(recovering&&active.simulationId&&form.get('endInterruptedPractice')!=='true')throw new AppError(400,'Recover the recording and end this interrupted circuit before starting another run.');
  if(!isDrill&&!ownsRecording(active,req.headers.get('x-mmi-recorder'))&&!recovering)throw new AppError(409,'This attempt belongs to another window. Finish and upload it there.');
  if(!isDrill&&form.get('recordingId')!==active.recordingId)throw new AppError(409,'This recording belongs to an earlier attempt. Keep your local copy and refresh.');
  if(!(file instanceof File)||file.size<100)throw new AppError(400,'The recording is empty. Keep this window open and try saving a usable file.');
  if(file.size>maxRecordingBytes)throw new AppError(413,'This recording is over 64 MiB. Keep your local copy and use a smaller recording.');
  if(!/^(audio\/(webm|mp4|mpeg|mp3|wav|x-wav|ogg|aac|x-m4a)|video\/(webm|mp4))/.test(file.type))throw new AppError(400,'Use a supported audio file: WebM, M4A, MP3, WAV or OGG.');
  const duration=Number(form.get('duration'));if(!Number.isFinite(duration)||duration<0||duration>(isDrill?80:(active.responseSeconds??baseResponseSeconds)+5))throw new AppError(400,'The recording duration does not fit this task. Keep the file and log a technical issue if needed.');
  const rid=active.recordingId??'';if(!/^[a-f0-9-]{36}$/.test(rid))throw new AppError(400,'Invalid recording identifier.');
  const existing=attempts.find(a=>a.id===rid);if(existing)return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
  const key=`recordings/${user.userId}/${rid}/${crypto.randomUUID()}`;await bindings().BUCKET.put(key,file.stream(),{httpMetadata:{contentType:file.type}});
  if(!isDrill){advanceSimulation(s,active);endRecoveredPractice(s,active,form.get('endInterruptedPractice')==='true');s.active=null;}
  const note=String(form.get('technicalNote')||'').slice(0,2000);const now=Date.now();
  if(note)s.variations.push({at:now,exercise:active.id,kind:'recording_issue_report',note});
  const db=bindings().DB;
  const r=await db.batch([
   db.prepare('INSERT INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,audio_key,mime,notes,created_at) SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=?)').bind(rid,user.userId,active.id,active.attempt,isDrill?'drill':'audio',Math.round(duration),key,file.type,note,now,user.userId,revision),
   db.prepare('UPDATE sessions SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(s),now,user.userId,revision)
  ]);
  if(!r[0].meta.changes){await bindings().BUCKET.delete(key);throw new AppError(409,'Progress changed in another window. Your recording is still available on this device; refresh before uploading it again.');}
  return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
 }
 const b=await req.json() as StudioBody;const action=b.action;
 if(action==='start'){
  if(!s.startedAt)s.startedAt=Date.now();s.aiConsent=!!b.aiConsent;
 }else if(action==='begin-case'){
  if(s.active)return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
  const optional=/^P(0[1-9]|1[0-5])$/.test(b.id??'')&&next.kind==='readout';
  if(!optional&&(next.kind!=='case'||b.id!==next.id))throw new AppError(423,'This question is not available yet. Follow the current step.');
  const owner=req.headers.get('x-mmi-recorder');if(!owner||!/^[-a-f0-9]{36}$/.test(owner))throw new AppError(400,'This window needs a recording identifier. Reload before starting a new question.');
  s.active={recorderOwner:owner,id:b.id??'',attempt:optional?attempts.filter(a=>a.exercise_id===b.id).length+1:(next.attempt??0),openedAt:Date.now(),recordingId:crypto.randomUUID(),preparationSeconds:basePreparationSeconds,responseSeconds:defaultResponseSeconds,captureVideo:!!b.captureVideo};
 }else if(action==='simulation-start'){
  if(!simulationStartOpen(s,attempts))throw new AppError(423,'Finish the current recording, running circuit or protected exit test before starting another Test room practice.');
  let config;try{config=simulationSettings(b.settings as Record<string,unknown>|undefined);}catch(e){throw new AppError(400,errText(e));}
  const owner=req.headers.get('x-mmi-recorder');if(!owner||!/^[-a-f0-9]{36}$/.test(owner))throw new AppError(400,'Reload before starting a new Test room run.');
  if(s.rehearsal)s.rehearsalHistory.push(s.rehearsal);
  s.rehearsal={id:crypto.randomUUID(),...config,recorderOwner:owner,status:'running',startedAt:Date.now(),index:0,recordingIds:[],breakComplete:false,timingSource:config.timingMode==='unified'?'Configurable demo station timer.':'Learner-selected split training settings; saved course timings retained'};
 }else if(action==='simulation-open'){
  if(next.kind!=='sim-step'||s.active)throw new AppError(409,'This station is not ready to open.');
  const r=s.rehearsal,owner=req.headers.get('x-mmi-recorder');if(!owner||!/^[-a-f0-9]{36}$/.test(owner))throw new AppError(400,'Reload before starting a new recording.');if(!r)throw new AppError(409,'No rehearsal is running.')
  if(!ownsRecording(r,owner))throw new AppError(409,'This circuit is running in another window. Continue there so the station clock stays on one device.');
  const openedAt=Date.now();
  s.active={id:next.id,attempt:attempts.filter(a=>a.exercise_id===next.id).length+1,openedAt,recordingId:crypto.randomUUID(),recorderOwner:owner,preparationSeconds:r.preparationSeconds,responseSeconds:r.responseSeconds,captureVideo:r.captureVideo,simulationId:r.id,station:(r.index??0)+1,stationCount:r.count??0,...(r.timingMode==='unified'?{timingMode:'unified',answerStartedAt:openedAt}:{})};
 }else if(action==='simulation-transition-complete'){
  if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');if(!ownsRecording(s.rehearsal,req.headers.get('x-mmi-recorder')))throw new AppError(409,'Continue this circuit in the window that started it.');
  try{completeSimulationTransition(s);}catch(e){throw new AppError(423,errText(e));}
 }else if(action==='simulation-break-start'){
  if(next.kind!=='sim-break')throw new AppError(409,'There is no current rehearsal break.');if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');
  if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');if(!ownsRecording(s.rehearsal,req.headers.get('x-mmi-recorder')))throw new AppError(409,'Continue this circuit in the window that started it.');
  if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');if(s.rehearsal.breakStartedAt==null)s.rehearsal.breakStartedAt=Date.now();
 }else if(action==='simulation-break-complete'||action==='simulation-break-skip'){
  if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');if(!ownsRecording(s.rehearsal,req.headers.get('x-mmi-recorder')))throw new AppError(409,'Continue this circuit in the window that started it.');
  try{completeSimulationBreak(s,Date.now(),action==='simulation-break-skip');}catch(e){throw new AppError(423,errText(e));}
  if(action==='simulation-break-skip')s.variations.push({at:Date.now(),kind:'skipped_test_room_rest',simulationId:s.rehearsal.id});
 }else if(action==='simulation-abandon'){
  if(!simulationRunning(s)||s.active)throw new AppError(409,'Save the active recording or log its technical failure before ending an abandoned circuit.');
  if(b.confirmAbandoned!==true)throw new AppError(400,'Confirm that the original circuit window has been closed and you want to end its remaining stations.');
  if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');const now=Date.now();s.rehearsal.status='ended_early';s.rehearsal.endedAt=now;s.rehearsal.endReason='Learner confirmed the original circuit window was abandoned.';s.variations.push({at:now,kind:'abandoned_test_room_circuit',simulationId:s.rehearsal.id,note:s.rehearsal.endReason});
 }else if(action==='simulation-end'){
  if(!simulationRunning(s)||s.active)throw new AppError(409,'Save the current recording or log its technical failure first.');if(!s.rehearsal)throw new AppError(409,'There is no current rehearsal.');if(!ownsRecording(s.rehearsal,req.headers.get('x-mmi-recorder')))throw new AppError(409,'End this circuit in the window that started it.');s.rehearsal.status='ended_early';s.rehearsal.endedAt=Date.now();
 }else if(action==='start-answer'){
  if(!s.active||s.active.recordingId!==b.recordingId||!ownsRecording(s.active,req.headers.get('x-mmi-recorder')))throw new AppError(409,'Start this response in the window that opened it.');
  if(s.active.answerStartedAt)return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
  const prepEnd=(s.active.openedAt??0)+(s.active.preparationSeconds??0)*1000;
  if(!s.active.simulationId&&Date.now()<prepEnd)throw new AppError(423,'This pack response starts after its full preparation time.');
  if(Date.now()>=recordingDeadline(s.active))throw new AppError(409,'The original recording window has elapsed. Log a technical issue if recording failed.');
  s.active.answerStartedAt=s.active.simulationId?Math.min(Date.now(),prepEnd):prepEnd;
 }else if(action==='technical-loss'){
  if(!s.active||typeof b.reason!=='string'||b.reason.trim().length<15)throw new AppError(400,'Describe the actual recording or timing failure before continuing.');
  if(!ownsRecording(s.active,req.headers.get('x-mmi-recorder'))&&Date.now()<recordingDeadline(s.active))throw new AppError(409,'This recording is open in another window. Return there or wait until its original window has elapsed.');
  if(b.recordingId&&s.active.recordingId!==b.recordingId)throw new AppError(409,'This recording has changed. Refresh before continuing.');
  const a=s.active;advanceSimulation(s,a);endRecoveredPractice(s,a,b.endInterruptedPractice===true);s.active=null;const now=Date.now();s.variations.push({at:now,exercise:a.id,kind:'technical_loss',note:b.reason.slice(0,2000)});const db=bindings().DB;const results=await db.batch([db.prepare('INSERT OR IGNORE INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,notes,created_at) SELECT ?,?,?,?,?,0,?,? WHERE EXISTS (SELECT 1 FROM sessions WHERE user_id=? AND revision=?)').bind(a.recordingId,user.userId,a.id,a.attempt,'technical_loss',b.reason.slice(0,2000),now,user.userId,revision),db.prepare('UPDATE sessions SET state=?,revision=revision+1,updated_at=? WHERE user_id=? AND revision=?').bind(JSON.stringify(s),now,user.userId,revision)]);if(!results[1].meta.changes)throw new AppError(409,'Progress changed in another window. Refresh before logging this issue again.');return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
 }else if(action==='complete-lesson'){
  if(next.kind!=='lesson'||next.id!==b.id)throw new AppError(423,'Work through the current lesson first.');s.completed.push(b.id);
 }else if(action==='drill-note'){
  if(next.kind!=='drill'||next.id!==b.id||typeof b.note!=='string'||b.note.trim().length<5)throw new AppError(400,'Add your own short attempt before opening the check.');
  s.drills[b.id]={...(s.drills[b.id]||{}),note:b.note.slice(0,3000),at:Date.now()};
 }else if(action==='drill-check'){
  if(next.kind!=='drill'||next.id!==b.id||!s.drills[b.id]?.note)throw new AppError(400,'Try the drill first, then check it.');
  s.drills[b.id].checked=true;s.drills[b.id].reflection=String(b.reflection||'').slice(0,3000);if(b.id.startsWith('S'))s.completed.push(b.id);
 }else if(action==='recall'){
  if(next.kind!=='recall'||typeof b.notes!=='string'||b.notes.trim().length<20)throw new AppError(400,'Write a few truthful recall keywords before continuing.');
  s.recall={notes:b.notes.slice(0,5000),ids:(b.ids||[]).filter((id:string)=>pack.documents[id]).slice(0,3),at:Date.now()};s.completed.push('recall');
 }else if(action==='review-complete'){
  const a=attempts.find(a=>a.id===b.id);if(!a||!feedbackOpen(s,attempts,a))throw new AppError(423,'This feedback stage is still closed.');
  if(typeof b.note!=='string'||b.note.trim().length<5)throw new AppError(400,'Save one observation or next repair.');
  await bindings().DB.prepare('UPDATE attempts SET notes=? WHERE id=? AND user_id=?').bind(b.note.slice(0,4000),a.id,user.userId).run();if(!s.reviewed.includes(a.id))s.reviewed.push(a.id);s.focus=b.note.slice(0,300);
 }else if(action==='pause-start'){
  if(next.kind!=='pause')throw new AppError(409,'There is no current break.');if(!s.pauses[next.id])s.pauses[next.id]={startedAt:Date.now()};
 }else if(action==='pause-complete'){
  if(next.kind!=='pause'||!s.pauses[next.id])throw new AppError(400,'Start the break timer first.');
  const started=(s.pauses[next.id]??{}).startedAt??0;const elapsed=(Date.now()-started)/60000;if(next.mandatory&&elapsed<(next.minutes??0))throw new AppError(423,'The five-minute midpoint break is still running.');
  if(elapsed<(next.minutes??0)&&!b.acknowledgeEarly)throw new AppError(400,'This is earlier than the planned break. Confirm the schedule variation to continue.');
  s.pauses[next.id].endedAt=Date.now();s.pauses[next.id].actualMinutes=elapsed;if(elapsed<(next.minutes??0))s.variations.push({at:Date.now(),kind:'shortened_rest',id:next.id,planned:next.minutes,actual:elapsed});s.completed.push(next.id);
 }else if(action==='warmup'){
  if(next.kind!=='warmup'||typeof b.note!=='string'||b.note.trim().length<5)throw new AppError(400,'Choose one earlier response and note the short repair you practised.');s.completed.push(next.id);s.focus=b.note.slice(0,500);
 }else if(action==='exit-start'){
  if(next.kind!=='exit-brief'||!b.ready)throw new AppError(423,'Complete the preparation sequence and recording check first.');s.exitStarted=true;s.exposed=!!b.exposed;s.exitStartedAt=Date.now();
 }else if(action==='integrity'){
  if(next.kind!=='integrity'||!b.checked)throw new AppError(423,'Check all ten original files for technical usability first.');
  const losses:Record<string,{reason:string;source:string;at:number}>={};for(const [id,v]of Object.entries(b.losses||{})){if(!/^E(0[1-9]|10)$/.test(id)||typeof v!=='string'||v.trim().length<15)throw new AppError(400,'A technical loss needs a specific description and evidence, not dissatisfaction with an answer.');losses[id]={reason:v.slice(0,2000),source:'operator-reported',at:Date.now()};}
  for(const a of attempts.filter(a=>/^E/.test(a.exercise_id??'')&&a.mode==='technical_loss'))if(!losses[a.exercise_id??''])losses[a.exercise_id??'']={reason:a.notes??'',source:'recording-stage technical loss',at:Date.now()};
  s.losses=losses;s.reserves=reserveAssignments(losses) as Record<string,unknown>;s.integrityClosed=true;
 }else if(action==='profile-preference'){
  if(!learningOpen(s,attempts)||!pack.documents[b.id??''])throw new AppError(423,'Personal material is available during learning.');
  const bid=b.id??'';s.hiddenProfiles=s.hiddenProfiles.filter((id:string)=>id!==bid);if(b.hidden)s.hiddenProfiles.push(bid);if(typeof b.correction==='string')s.corrections[bid]={text:b.correction.slice(0,5000),at:Date.now(),source:'learner correction'};
 }else if(action==='consent'){s.aiConsent=!!b.value;
 }else if(action==='listener-rating'){
  const a=attempts.find(a=>a.id===b.id);if(!a||!feedbackOpen(s,attempts,a))throw new AppError(423,'Review is not yet available.');
  if(!b.heard||![0,1,2,3,'UJ'].includes(b.task as 0|1|2|3|'UJ')||!['clear','usable','obstructed','not_assessed'].includes(b.communication??'')||!['self','human'].includes(b.source??'')||String(b.evidence||'').trim().length<10)throw new AppError(400,'Record the task rating, communication judgment, listener source and specific evidence. Confirm that the recording was heard.');
  const prev=a.human_rating?(typeof a.human_rating==='string'?JSON.parse(a.human_rating):a.human_rating):null;const rating={task:b.task,communication:b.communication,source:b.source,evidence:String(b.evidence).slice(0,5000),concern:!!b.concern,dispute:!!b.dispute,at:Date.now(),history:prev?[...(prev.history||[]),{...prev,history:undefined}]:[]};
  await bindings().DB.prepare('UPDATE attempts SET human_rating=? WHERE id=? AND user_id=?').bind(JSON.stringify(rating),a.id,user.userId).run();
 }else throw new AppError(400,'That action is not supported.');
 // A request cannot cross a privacy change or a protected practice boundary,
 // even if that boundary has ended by the time the host returns its result.
 if(['begin-case','simulation-start','simulation-open','exit-start','profile-preference','consent','start'].includes(action))s.coachEpoch=(s.coachEpoch||0)+1;
 await save(user.userId,s,revision);return json(await bootstrap(user.userId,req.headers.get('x-mmi-recorder')));
 }catch(e){return fail(e);}}
