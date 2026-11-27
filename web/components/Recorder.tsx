'use client';
// These components synchronize imperative DOM, MediaRecorder, viewport and timer state across renders; the refs and effect-driven setState below are intentional runtime state, not render output.
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect, react-hooks/purity, react-hooks/exhaustive-deps */
import {useState,useEffect,useRef} from 'react';
import type {ActiveSession} from '@/lib/types';
import {errText} from '@/lib/types';
import {Upload,Download,LoaderCircle,ArrowRight} from 'lucide-react';
import {getDraft,putDraft,deleteDraft,AudioDraft} from '@/lib/drafts';
import {recordingDeadline} from '@/lib/simulation.mjs';
import {uploadRecording} from '@/lib/recording-upload.mjs';
import {requestEquipmentMedia} from '@/lib/equipment-media.mjs';
import AssessmentRoom from './AssessmentRoom';
import {Modal,Notice,api,recordingHeaders,time} from './UI';
export default function Recorder({active,prompt,onSaved,onFailure,serverTime}:{active:ActiveSession;prompt:string;onSaved:(data:unknown)=>void;onFailure:(reason:string)=>void;serverTime:number}){
 const a=active;const recId=active.recordingId??'';const aid=active.id??'';const att=active.attempt??0;const openedAt=active.openedAt??0;const prepSeconds=active.preparationSeconds??0;const respSeconds=active.responseSeconds??0;
 const [now,setNow]=useState(Date.now()),[status,setStatus]=useState('initializing'),[error,setError]=useState(''),[draft,setDraft]=useState<AudioDraft|null>(null),[busy,setBusy]=useState(false),[uploadPercent,setUploadPercent]=useState(0),[level,setLevel]=useState(0),[loss,setLoss]=useState(''),[help,setHelp]=useState(false),[stoppedSeconds,setStoppedSeconds]=useState<number|null>(null);
 const [retry,setRetry]=useState(0);
 const [denied,setDenied]=useState(false);
 const camera=useRef<HTMLVideoElement|null>(null),recorder=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),chunks=useRef<Blob[]>([]),started=useRef(0),lastBackup=useRef(0),audioCtx=useRef<AudioContext|null>(null),ready=useRef(false),issue=useRef(''),done=useRef(false),starting=useRef(false),autoSubmit=useRef(false),backup=useRef(Promise.resolve()),saving=useRef(false),alive=useRef(true),deadline=useRef(recordingDeadline(active));
 deadline.current=recordingDeadline(active);
 const delta=useRef(Date.now()-serverTime),serverNow=now-delta.current;
 const unified=a.timingMode==='unified';
 const answerStartedAt=a.answerStartedAt??(unified?openedAt:undefined);
 const prep=Math.max(0,Math.ceil((openedAt+prepSeconds*1000-serverNow)/1000));
 const left=Math.max(0,Math.ceil((recordingDeadline(active)-serverNow)/1000));
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),200);return()=>clearInterval(t);},[]);
 function persist(d:AudioDraft){backup.current=backup.current.catch(()=>{}).then(()=>putDraft(d)).catch(()=>{issue.current='Device recovery storage was unavailable. Keep this window open until upload completes.';});}
 useEffect(()=>{alive.current=true;let cancelled=false,raf=0;const permission=new AbortController();let setupStream:MediaStream|null=null;let setupContext:AudioContext|null=null;async function setup(){
  try{const saved=await getDraft(recId);if(cancelled)return;if(saved&&saved.blob.size>100){if(!alive.current)return;setDraft({...saved,finished:true,issue:saved.finished?saved.issue:'Recovered after an interruption. Check timing and completeness before treating this as a usable response.'});setStoppedSeconds(Math.max(0,Math.ceil((deadline.current-((saved.at||Date.now())-delta.current))/1000)));setStatus('ready');done.current=true;return;}}catch{if(cancelled)return;issue.current='Device recovery storage was unavailable.';}
  if(cancelled)return;
  if(Date.now()-delta.current>=recordingDeadline(active)){setStatus('error');setError('The recording window has elapsed. Log a technical issue if the response was lost.');return;}
  try{
   if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw new Error('This browser cannot record here. Use a current browser over HTTPS.');
   const s=await requestEquipmentMedia({getUserMedia:constraints=>navigator.mediaDevices.getUserMedia(constraints),constraints:{audio:{echoCancellation:true,noiseSuppression:true},video:a.captureVideo?{facingMode:'user',width:{ideal:640},height:{ideal:360},aspectRatio:{ideal:16/9}}:false},signal:permission.signal});if(cancelled||!alive.current){s.getTracks().forEach(t=>t.stop());return;}setupStream=s;stream.current=s;if(camera.current)camera.current.srcObject=s;
   const mime=(a.captureVideo?['video/webm;codecs=vp8,opus','video/mp4','video/webm']:['audio/webm;codecs=opus','audio/mp4','audio/webm']).find(t=>MediaRecorder.isTypeSupported(t));const m=new MediaRecorder(s,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:64000,videoBitsPerSecond:respSeconds>1500?180000:250000});recorder.current=m;
   // The level meter is optional: a suspended AudioContext must not prevent the
   // actual recorder from becoming ready or change the station's deadline.
   try{const ctx=new AudioContext();setupContext=ctx;audioCtx.current=ctx;void ctx.resume().catch(()=>{});const analyser=ctx.createAnalyser();ctx.createMediaStreamSource(s).connect(analyser);analyser.fftSize=256;const values=new Uint8Array(analyser.frequencyBinCount);
    const meter=()=>{if(cancelled)return;analyser.getByteFrequencyData(values);if(alive.current)setLevel(Math.min(1,values.reduce((a,b)=>a+b,0)/values.length/80));raf=requestAnimationFrame(meter);};meter();
   }catch{setLevel(0);}
   m.ondataavailable=e=>{if(e.data.size){chunks.current.push(e.data);const at=Date.now();if(at-lastBackup.current>=5000){lastBackup.current=at;persist({id:recId,blob:new Blob(chunks.current,{type:m.mimeType}),duration:Math.max(0,(at-started.current)/1000),finished:false,at,issue:issue.current});}}};
   m.onstop=()=>{const stoppedAt=Date.now(),d={id:recId,blob:new Blob(chunks.current,{type:m.mimeType}),duration:Math.max(0,(stoppedAt-started.current)/1000),finished:true,issue:issue.current,at:stoppedAt};done.current=true;persist(d);s.getTracks().forEach(t=>t.stop());cancelAnimationFrame(raf);if(alive.current){setStoppedSeconds(Math.max(0,Math.ceil((deadline.current-(stoppedAt-delta.current))/1000)));setDraft(d);setStatus('ready');}};
   m.onerror=()=>{issue.current='The browser reported a recording error.';autoSubmit.current=false;if(alive.current)setError(issue.current);if(m.state==='recording')m.stop();};s.getTracks().forEach(track=>track.onended=()=>{if(!done.current&&m.state==='recording'){issue.current='Camera or microphone access ended before the response finished.';autoSubmit.current=false;m.stop();}});
   ready.current=true;setStatus('prepared');
  }catch(e){cancelAnimationFrame(raf);setupStream?.getTracks().forEach(track=>track.stop());setupContext?.close().catch(()=>{});if(!cancelled&&alive.current){ready.current=false;const en=e instanceof Error?e.name:'';setDenied(en==='NotAllowedError'||en==='TimeoutError');setStatus('error');setError(en==='TimeoutError'?'Device access did not finish. Check the permission prompt and use technical help. The original station deadline has been retained.':en==='NotAllowedError'?'Camera or microphone access was not allowed. Check MMI Studio permissions and use technical help. The original station deadline has been retained.':errText(e)||'Allow camera and microphone access in your browser, then use the technical recovery controls.');}}
 }
 setup();const unload=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',unload);
 const hidden=(event:Event)=>{if((document.hidden||event.type==='mmi-native-background')&&recorder.current?.state==='recording')issue.current='The recording page was hidden during this response. Check the recording for interruptions.';};document.addEventListener('visibilitychange',hidden);window.addEventListener('mmi-native-background',hidden);
 let wake:WakeLockSentinel|null=null;async function keepAwake(){try{wake=await navigator.wakeLock?.request('screen')??null;}catch{}}keepAwake();
 return()=>{cancelled=true;permission.abort();alive.current=false;cancelAnimationFrame(raf);ready.current=false;if(recorder.current?.state==='recording')recorder.current.stop();stream.current?.getTracks().forEach(t=>t.stop());audioCtx.current?.close().catch(()=>{});wake?.release().catch(()=>{});window.removeEventListener('beforeunload',unload);document.removeEventListener('visibilitychange',hidden);window.removeEventListener('mmi-native-background',hidden);};
 },[recId,retry]);
 async function startAnswer(){if(starting.current||!ready.current||done.current)return;starting.current=true;setError('');try{const d=await api({action:'start-answer',recordingId:recId});onSaved(d);}catch(e){setError(errText(e));setStatus('error');}finally{starting.current=false;}}
 useEffect(()=>{if(done.current||!ready.current)return;const m=recorder.current;
  if(answerStartedAt&&left>0&&m?.state==='inactive'&&status==='prepared'){started.current=Date.now();if(serverNow-(answerStartedAt??0)>5000)issue.current='Recording began late. The original station deadline was retained.';try{m.start(1000);setStatus('recording');}catch(e){ready.current=false;stream.current?.getTracks().forEach(t=>t.stop());setStatus('error');setError(errText(e)||'Recording could not start. The original station deadline has been retained.');}}
  else if(!unified&&!answerStartedAt&&prep===0&&left>0&&status==='prepared')startAnswer();
  if(left===0){if(m?.state==='recording'){autoSubmit.current=true;m.stop();}else if(status==='prepared'){ready.current=false;stream.current?.getTracks().forEach(t=>t.stop());setStatus('error');setError('The original response window elapsed before recording could start. Log the technical issue.');}}
 },[answerStartedAt,unified,prep,left,status]);
 async function save(d=draft){if(!d||saving.current)return;saving.current=true;setBusy(true);setError('');try{const data=await uploadRecording({blob:d.blob,recordingId:recId,duration:d.duration,technicalNote:d.issue||''},recordingHeaders(),setUploadPercent);await backup.current;await deleteDraft(recId).catch(()=>{});onSaved(data);}catch(e){setError(errText(e)+' Your device copy is still available. Retry upload without re-recording.');}finally{saving.current=false;if(alive.current)setBusy(false);}}
 useEffect(()=>{if(draft&&status==='ready'&&autoSubmit.current){autoSubmit.current=false;save(draft);}},[draft,status]);
 async function upload(file:File){if(file.size>64*1024*1024){setError('Choose a file no larger than 64 MiB.');return;}const url=URL.createObjectURL(file),audio=new Audio(url);audio.onloadedmetadata=()=>{if(!Number.isFinite(audio.duration)||audio.duration>respSeconds+5){setError(`Could not confirm a duration within ${respSeconds} seconds. Use a file with duration metadata.`);URL.revokeObjectURL(url);return;}done.current=true;stream.current?.getTracks().forEach(t=>t.stop());const d={id:recId,blob:file,duration:audio.duration,finished:true,issue:'External recording uploaded; timing and recording conditions are learner-reported.',at:Date.now()};persist(d);setStoppedSeconds(left);setDraft(d);setStatus('ready');URL.revokeObjectURL(url);};audio.onerror=()=>{setError('This recording could not be opened.');URL.revokeObjectURL(url);};}
 const download=()=>{if(!draft)return;const a=document.createElement('a');a.href=URL.createObjectURL(draft.blob);a.download=`${aid}-a${att}.${draft.blob.type.includes('mp4')?(draft.blob.type.startsWith('video/')?'mp4':'m4a'):'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);};
 const station=a.station||Number(aid.slice(1))||1,count=a.stationCount||({B:3,G:5,T:5,R:3,E:10,X:5,P:15} as Record<string,number>)[aid[0]]||1;
 const phase=busy?'Uploading':status==='recording'?'Recording':status==='prepared'?(unified?'Connecting':'Thinking'):status==='ready'?'Recorded':status==='error'?'Device issue':'Connecting';
 return <><AssessmentRoom title={`Practice: MMI Station ${station}`} prompt={prompt} phase={phase} seconds={stoppedSeconds??(unified||answerStartedAt?left:prep)} unified={unified} uploading={busy} uploadProgress={uploadPercent} level={level} station={station} count={count} onHelp={()=>setHelp(true)} video={a.captureVideo?<video ref={camera} autoPlay muted playsInline/>:undefined} controls={<>
  {status==='prepared'&&!unified&&<><button className="exam-button" disabled={starting.current||(!a.simulationId&&prep>0)} onClick={startAnswer}>Start Answer <ArrowRight size={16}/></button><p className="small muted">{a.simulationId?'Start when ready. This trainer starts recording automatically when thinking time ends.':'This pack uses the full preparation period. Recording starts automatically at zero.'}</p></>}
  {status==='recording'&&<button className="exam-button" onClick={()=>{autoSubmit.current=true;recorder.current?.stop();}}>Submit</button>}
  {status==='ready'&&!busy&&<><button className="exam-button" onClick={()=>save()}><Upload size={18}/>Submit recording</button><button className="text-button" onClick={download}><Download size={16}/>Keep a device copy</button><p className="small muted">{time(Math.round(draft?.duration||0))} recorded. Playback opens after the protected block.</p></>}
  {(status==='initializing'||(unified&&status==='prepared'))&&<span className="subtle"><LoaderCircle className="spin" size={18}/>{a.captureVideo?'Connecting your camera and microphone…':'Connecting your microphone…'}</span>}
  {status==='error'&&denied&&!draft&&!done.current&&left>0&&<button className="exam-button" onClick={()=>{
   setDenied(false);
   setError('');
   setStatus('initializing');
   setRetry(n=>n+1);
  }}>Retry device access</button>}
  {status==='error'&&<button className="exam-button" onClick={()=>setHelp(true)}>Open technical help</button>}
 </>}>{error&&<div className="assessment-notice"><Notice error>{error}</Notice></div>}{draft?.issue&&<div className="assessment-notice"><Notice>{draft.issue}</Notice></div>}</AssessmentRoom>
 {help&&<Modal title="Practice technical help" onClose={()=>setHelp(false)}><Notice>This is MMI Studio help. It does not contact Acuity. During the real interview, stay on the assessment page and use the provider’s support bubble.</Notice><p>Keep this window open while recording or uploading. Check browser camera and microphone permissions. Close other apps using your camera. Do not switch devices midway through an answer.</p>{draft&&<button className="button secondary" onClick={download}><Download size={17}/>Save my recovery copy</button>}{status==='error'&&<label className="button secondary"><Upload size={17}/>Upload a recovery recording<input type="file" accept="audio/*,video/mp4,video/webm" hidden onChange={e=>{const f=e.target.files?.[0];if(f)upload(f);}}/></label>}<details className="technical"><summary>Log an actual technical failure</summary><p>A failed camera, microphone or upload can be recorded as a technical loss. Hesitation or dissatisfaction with an answer is not technical failure. The original opportunity remains in your history.</p><textarea value={loss} onChange={e=>setLoss(e.target.value)} placeholder="What failed, when, and what evidence is available?"/><button className="button secondary" disabled={loss.trim().length<15||busy||status==='recording'} onClick={()=>onFailure(loss)}>Log technical loss & continue</button>{status==='recording'&&<p className="small">Submit the current clip before recording a loss so the available evidence is preserved.</p>}</details></Modal>}
 </>;
}
