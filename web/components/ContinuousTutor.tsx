'use client';
import {useEffect,useState,useRef} from 'react';
import {Mic,MessageCircle,BookHeart,Send,Leaf,Lock,LoaderCircle,Volume2,ArrowUpRight,ArrowDown,ArrowRight,RotateCcw,X,Check,FileText} from 'lucide-react';
import {Notice,get,enqueueCoach,syncPractice,time} from './UI';
import Markdown from './Markdown';
import {Sprout} from './Illustrations';

function draftKey(){
 const scope=document.cookie.match(/(?:^|;\s*)mmi_scope=([a-f0-9-]{36})(?:;|$)/)?.[1];
 return scope?'mmi-tutor-draft:'+scope:null;
}
function savedDraft(){try{const key=draftKey();return key?sessionStorage.getItem(key)||'':'';}catch{return '';}}
function active(j:any){return j.status==='queued'||j.status==='running';}
function stamp(at:number){return new Date(at).toLocaleString([],{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});}
export function JobStatus({job,now,onRetry,retrying}:any){
 if(!job||job.status==='done')return null;
 const label=job.action==='chat'?'Tutor reply':job.action==='transcribe'?'Transcription':'Content review';
 return <div className={`tutor-job ${job.status==='failed'?'failed':''}`} role="status">
  {active(job)?<LoaderCircle size={15} className="spin"/>:<RotateCcw size={15}/>}
  <span>{job.status==='queued'?`${label} queued · you can keep studying`:job.status==='running'?`${label} in progress · sent ${time((now-job.createdAt)/1000)} ago`:job.error||`${label} did not finish. Your saved work is safe.`}</span>
  {job.status==='failed'&&<button className="text-button" disabled={retrying===job.id} onClick={()=>onRetry(job)}>{retrying===job.id?'Sending…':'Retry'}</button>}
 </div>;
}
function PracticeEntry({attempt:a,jobs,now,onRetry,retrying,onDiscuss,onReview}:any){
 const pending=jobs.filter((j:any)=>j.attempt===a.id&&active(j));
 const failed=jobs.filter((j:any)=>j.attempt===a.id&&j.status==='failed'&&!(j.action==='transcribe'?a.transcript:a.feedback)&&!pending.some((p:any)=>p.action===j.action));
 const latestFailures=failed.filter((j:any)=>!failed.some((x:any)=>x.action===j.action&&x.createdAt>j.createdAt));
 return <article className="message practice-entry" id={'practice-'+a.id} aria-label={`${a.exercise_id} practice record`}>
  <div className="practice-entry-heading"><span className="practice-entry-icon"><Mic size={18}/></span><div><strong>{a.exercise_id} · {a.mode==='drill'?'Speaking drill':'Practice answer'} {a.attempt_no}</strong><span className="entry-time">{stamp(a.created_at)} · {time(a.duration)}</span></div><span className="pill mint"><Check size={12}/> Saved</span></div>
  {a.mode==='technical_loss'?<p>{a.notes||'Technical loss preserved. No complete recording is available.'}</p>:<>
   <details><summary>Play your saved recording</summary>{a.mime?.startsWith('video/')?<video controls playsInline preload="none" src={'/api/studio?action=audio&attempt='+a.id}/>:<audio controls preload="none" src={'/api/studio?action=audio&attempt='+a.id}/>}</details>
   {a.prompt&&<details><summary>The question you answered</summary><Markdown text={a.prompt}/></details>}
   {a.transcript?<details className="timeline-transcript"><summary><FileText size={15}/> Your transcript</summary><p className="transcript">{a.transcript}</p><p className="small muted">Machine transcript — check names and wording against your recording.</p></details>:!pending.length&&!latestFailures.length&&<p className="small muted">Saved for transcription when your Mac tutor is available and AI is enabled.</p>}
   {a.feedback&&<div className="timeline-feedback"><span className="eyebrow">TUTOR’S CONTENT REVIEW · PROVISIONAL</span><p><strong>What worked:</strong> {a.feedback.whatWorked}</p><p><strong>Next repair:</strong> {a.feedback.contentPriority}</p><details><summary>Evidence and a small exercise</summary><blockquote>{a.feedback.evidence}</blockquote><p>{a.feedback.explanation}</p><p><strong>Try this:</strong> {a.feedback.practiceNext}</p><p className="small muted">{a.feedback.uncertainty} Spoken delivery is not assessed from text.</p></details></div>}
   {[...pending,...latestFailures].map((j:any)=><JobStatus key={j.id} job={j} now={now} onRetry={onRetry} retrying={retrying}/>)}
  </>}
  {a.notes&&a.mode!=='technical_loss'&&<div className="timeline-reflection"><strong>Your reflection</strong><p>{a.notes}</p></div>}
  <div className="button-row"><button className="text-button" onClick={()=>onDiscuss(a)}><MessageCircle size={14}/> Discuss this answer here</button><button className="text-button" onClick={()=>onReview(a.id)}>Open full review <ArrowRight size={14}/></button></div>
 </article>;
}
export default function TutorPanel({data,context,clearContext,onContext,onSettings,onPractice,onReview,visible}:any){
 const [scope]=useState(draftKey);
 const [conversation,setConversation]=useState<any>({messages:[],attempts:[],jobs:[]}),[message,setMessage]=useState(savedDraft),[sending,setSending]=useState(false),[retrying,setRetrying]=useState(''),[error,setError]=useState(''),[connectionError,setConnectionError]=useState(''),[loaded,setLoaded]=useState(false),[newContent,setNewContent]=useState(false),[now,setNow]=useState(Date.now());
 const layout=useRef<HTMLDivElement>(null),viewport=useRef<HTMLDivElement>(null),nearBottom=useRef(true),firstLoad=useRef(true),snapshot=useRef(''),sendingRef=useRef(false),refreshRef=useRef<()=>Promise<void>>(async()=>{}),contextSeen=useRef<any>(null),draft=useRef(message),visibleRef=useRef(visible),outbox=useRef<any[]>([]);draft.current=message;visibleRef.current=visible;
 const locked=!!data.state.active||data.state.rehearsal?.status==='running'||(data.state.exitStarted&&!data.learningOpen);
 const scrollLatest=()=>{const el=viewport.current;if(el)el.scrollTop=el.scrollHeight;nearBottom.current=true;setNewContent(false);};
 useEffect(()=>{try{const key=draftKey();if(key&&scope===key)sessionStorage.setItem(key,message);}catch{}},[message,scope]);
 useEffect(()=>{
  const node=layout.current,vv=window.visualViewport;if(!visible||locked||!node||!vv)return;
  let frame=0;
  const update=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const field=document.activeElement,editing=field instanceof HTMLElement&&node.contains(field)&&field.matches('textarea,input,select');
   const mobile=window.matchMedia('(max-width: 680px), (max-height: 500px) and (pointer: coarse)').matches;
   const keyboard=mobile&&editing&&(window.innerHeight-vv.height>120||vv.height<500);
   node.style.setProperty('--mmi-tutor-viewport-height',`${Math.round(vv.height)}px`);
   node.toggleAttribute('data-keyboard-open',keyboard);
   if(keyboard)field.scrollIntoView({block:'nearest',inline:'nearest'});
  });};
  update();vv.addEventListener('resize',update);window.addEventListener('resize',update);document.addEventListener('focusin',update);document.addEventListener('focusout',update);
  return()=>{cancelAnimationFrame(frame);vv.removeEventListener('resize',update);window.removeEventListener('resize',update);document.removeEventListener('focusin',update);document.removeEventListener('focusout',update);node.style.removeProperty('--mmi-tutor-viewport-height');node.removeAttribute('data-keyboard-open');};
 },[visible,locked]);
 useEffect(()=>{
  if(context===contextSeen.current)return;contextSeen.current=context;
  // A lesson shortcut adds context to this conversation; it never replaces an
  // unfinished question. The suggested wording remains an explicit choice.
  if(context.message&&!draft.current.trim())setMessage(context.message);
 },[context]);
 useEffect(()=>{
  if(locked){setConversation({messages:[],attempts:[],jobs:[]});snapshot.current='';firstLoad.current=true;setLoaded(false);return;}
  let live=true,inFlight=false,autoInFlight=false;
  const refresh=async()=>{
   if(inFlight)return;inFlight=true;
   try{
    if(data.state.aiConsent&&!autoInFlight){autoInFlight=true;void syncPractice().catch(()=>{}).finally(()=>{autoInFlight=false;});}
    const d=await get('/api/studio?action=conversation');if(!live)return;
    if(!d.protected){outbox.current=outbox.current.filter(item=>!d.messages.some((m:any)=>m.jobId===item.job.id));d.messages=[...d.messages,...outbox.current.map(item=>item.message)];d.jobs=[...d.jobs,...outbox.current.filter(item=>!d.jobs.some((j:any)=>j.id===item.job.id)).map(item=>item.job)];}
    const signature=JSON.stringify([d.messages,d.attempts,d.jobs,d.protected]);
    if(signature!==snapshot.current){
     const follow=firstLoad.current||nearBottom.current;snapshot.current=signature;setConversation(d);
     if(follow&&visibleRef.current)requestAnimationFrame(scrollLatest);else if(!firstLoad.current)setNewContent(true);
     firstLoad.current=false;
    }
    setLoaded(true);setConnectionError('');
   }catch(e:any){if(live)setConnectionError('Conversation sync is delayed. Your saved messages and recordings are kept. '+e.message);}
   finally{inFlight=false;}
  };
  refreshRef.current=refresh;void refresh();const timer=setInterval(()=>{if(document.visibilityState==='visible')void refresh();},4000);
  const wake=()=>{if(document.visibilityState==='visible')void refresh();};window.addEventListener('online',wake);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',wake);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('online',wake);window.removeEventListener('focus',wake);document.removeEventListener('visibilitychange',wake);refreshRef.current=async()=>{};};
 },[locked,data.state.aiConsent]);
 useEffect(()=>{if(visible&&!locked){void refreshRef.current();if(nearBottom.current)requestAnimationFrame(scrollLatest);}},[visible,locked]);
 useEffect(()=>{const el=viewport.current;const pause=()=>{el?.querySelectorAll('audio,video').forEach(media=>(media as HTMLMediaElement).pause());if('speechSynthesis' in window)speechSynthesis.cancel();};if(!visible||locked)pause();return pause;},[visible,locked]);
 useEffect(()=>{if(!visible)return;const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[visible]);
 async function send(e:React.FormEvent){
  e.preventDefault();if(!message.trim()||sendingRef.current||locked||!data.state.aiConsent)return;
  const text=message.trim();sendingRef.current=true;setSending(true);setError('');
  try{
   const d=await enqueueCoach({...context,action:'chat',message:text});
   outbox.current.push({message:{id:d.jobId+':user',jobId:d.jobId,role:'user',content:text,created_at:Date.now(),status:d.status},job:{id:d.jobId,action:'chat',message:text,status:d.status||'queued',createdAt:Date.now(),updatedAt:Date.now(),error:d.error}});
   // Show the accepted question immediately, even if the history refresh is slow.
   setConversation((old:any)=>({...old,messages:old.messages.some((m:any)=>m.jobId===d.jobId)?old.messages:[...old.messages,{id:d.jobId+':user',jobId:d.jobId,role:'user',content:text,created_at:Date.now(),status:d.status}],jobs:[...old.jobs.filter((j:any)=>j.id!==d.jobId),{id:d.jobId,action:'chat',message:text,status:d.status||'queued',createdAt:Date.now(),updatedAt:Date.now(),error:d.error}]}));
   setMessage(v=>v.trim()===text?'':v);clearContext(context);nearBottom.current=true;requestAnimationFrame(scrollLatest);void refreshRef.current();
  }catch(e:any){setError(e.message||'The send was not confirmed. Your draft is still here.');}
  finally{sendingRef.current=false;setSending(false);}
 }
 async function retry(j:any){setRetrying(j.id);setError('');try{await enqueueCoach({action:j.action,...(j.message?{message:j.message}:{}),...(j.attempt?{attempt:j.attempt}:{}),...(j.lessonId?{lessonId:j.lessonId}:{}),...(j.profileId?{profileId:j.profileId}:{})});await refreshRef.current();}catch(e:any){setError(e.message);}finally{setRetrying('');}}
 const speak=(text:string)=>{if('speechSynthesis' in window){speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(text.replace(/[#*_]/g,'')));}};
 const {messages,attempts,jobs}=conversation;
 const written=data.learningOpen?Object.entries(data.state.drills||{}).filter(([,v]:any)=>v.note).map(([id,v]:any)=>({kind:'note',id:'note-'+id,at:v.at||0,value:{id,note:v.note,reflection:v.reflection}})):[];
 if(data.learningOpen&&data.state.recall?.notes)written.push({kind:'note',id:'personal-recall',at:data.state.recall.at||0,value:{id:'Personal recall',note:data.state.recall.notes,reflection:''}});
 const entries=[...written,...messages.map((m:any)=>({kind:'message',id:m.id,at:m.created_at,value:m})),...attempts.filter((a:any)=>a.reviewOpen).map((a:any)=>({kind:'practice',id:a.id,at:a.created_at,value:a})),...jobs.filter((j:any)=>j.action!=='chat'&&j.status==='done'&&attempts.some((a:any)=>a.id===j.attempt&&a.reviewOpen)).map((j:any)=>({kind:'update',id:'update-'+j.id,at:j.updatedAt,value:j}))].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id));
 const pending=jobs.filter(active),suggestion=context.message&&message.trim()!==context.message.trim()?context.message:null;
 if(locked)return <div className="card empty-state"><Lock size={34}/><h2>A little quiet for independent practice.</h2><p>Your conversation is saved. It returns after the protected recording block.</p><button className="button primary" onClick={onPractice}>Return to my practice</button></div>;
 return <div ref={layout} className="tutor-grid continuous-tutor"><section className="card chat-card"><div className="chat-header"><span className="tutor-avatar"><Leaf size={25}/></span><div><h2>Your MMI tutor</h2><p>One conversation, throughout your practice.</p></div><span className="pill mint"><Check size={12}/> Saved history</span></div>
 {!data.aiReady&&<Notice>Your Mac tutor is offline or its included usage is unavailable. Your history is saved. Keep the Mac awake and online. <button className="text-button" onClick={onSettings}>Connection details</button></Notice>}
 {!data.state.aiConsent&&<Notice>AI is off. <button className="text-button" onClick={onSettings}>Enable tutoring in Settings</button> for conversation and automatic practice transcription.</Notice>}
 {connectionError&&<Notice error>{connectionError}</Notice>}
 <div className="conversation-toolbar"><span>{pending.length?`${pending.length} ${pending.length===1?'task':'tasks'} in progress · continue studying while the tutor works`:'Lessons, saved answers and feedback stay together here.'}</span><button className="text-button" onClick={onPractice}>Current step <ArrowRight size={14}/></button></div>
 <div className="messages" ref={viewport} role="log" aria-label="Your continuous tutor conversation" aria-live="polite" aria-relevant="additions" onScroll={()=>{const el=viewport.current;if(el){nearBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<90;if(nearBottom.current)setNewContent(false);}}}>
 {!loaded&&<div className="thinking"><LoaderCircle className="spin" size={17}/> Loading your saved conversation…</div>}
 {loaded&&entries.length===0&&<div className="chat-empty"><Sprout variant="small"/><h3>We can take it one idea at a time.</h3><p>This is your conversation for the whole course. Saved recordings appear here with transcripts and content feedback when their practice block opens.</p><div className="starter-prompts">{(data.learningOpen?['Teach me the next concept slowly.','Use my practice so far to help me choose one repair.','I freeze when I start speaking. Help me practise.']:['Explain how this preparation window works.','Help me check my recording setup.']).map(t=><button key={t} onClick={()=>setMessage(t)}>{t}<ArrowUpRight size={16}/></button>)}</div></div>}
 {entries.map((entry:any)=>entry.kind==='note'?<article key={entry.id} className="message practice-entry"><div className="message-label">YOUR SAVED PRACTICE · {entry.value.id}<time>{stamp(entry.at)}</time></div><p className="transcript">{entry.value.note}</p>{entry.value.reflection&&<div className="timeline-reflection"><strong>Your adjustment</strong><p>{entry.value.reflection}</p></div>}</article>:entry.kind==='update'?<div key={entry.id} className="practice-update"><Check size={15}/><span>{entry.value.action==='transcribe'?'Transcript':'Content feedback'} ready · {attempts.find((a:any)=>a.id===entry.value.attempt)?.exercise_id}</span><button className="text-button" onClick={()=>{const el=document.getElementById('practice-'+entry.value.attempt);if(el&&viewport.current){viewport.current.scrollTop=el.offsetTop-viewport.current.offsetTop;nearBottom.current=false;}}}>View in conversation <ArrowUpRight size={13}/></button></div>:entry.kind==='practice'?<PracticeEntry key={entry.id} attempt={entry.value} jobs={jobs} now={now} onRetry={retry} retrying={retrying} onReview={onReview} onDiscuss={(a:any)=>{onContext({attempt:a.id,message:'Help me work through this answer, one repair at a time. Use my transcript and previous feedback.'});}}/>:(()=>{const m=entry.value,j=jobs.find((x:any)=>x.id===m.jobId),isSuperseded=j?.status==='failed'&&jobs.some((x:any)=>x.id!==j.id&&x.action==='chat'&&x.message===j.message&&x.createdAt>j.createdAt);return <article key={m.id} className={`message ${m.role}`}><div className="message-label">{m.role==='user'?'YOU':'YOUR TUTOR'} <time>{stamp(m.created_at)}</time></div><Markdown text={m.content}/>{m.role==='user'&&(j&&!isSuperseded?<JobStatus job={j} now={now} onRetry={retry} retrying={retrying}/>:<span className="message-saved"><Check size={12}/> Saved</span>)}{m.role==='assistant'&&<button className="text-button small" onClick={()=>speak(m.content)}><Volume2 size={14}/> Read aloud</button>}</article>;})())}
 </div>
 {newContent&&<button className="new-conversation-content" onClick={scrollLatest}><ArrowDown size={15}/> New activity · jump to latest</button>}
 {(context.attempt||context.lessonId||context.profileId)&&<div className="context-chip"><BookHeart size={15}/> Next message includes {context.lessonId||context.profileId||data.attempts.find((a:any)=>a.id===context.attempt)?.exercise_id||'this answer'}<button className="icon-button" onClick={()=>clearContext()} aria-label="Remove context from next message"><X size={15}/></button></div>}
 {suggestion&&<button className="context-suggestion" onClick={()=>setMessage(v=>v.trim()?v+'\n\n'+suggestion:suggestion)}>Add suggested question: {suggestion}</button>}
 {error&&<Notice error>{error}</Notice>}
 <form className="chat-compose" onSubmit={send}><label className="sr-only" htmlFor="tutor-message">Message your tutor</label><textarea id="tutor-message" value={message} onChange={e=>setMessage(e.target.value)} rows={2} maxLength={8000} placeholder="Ask, reflect, or practise in your own words…" onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();void send(e);}}}/><button type="submit" className="send-button" aria-label={sending?'Sending message':'Send message'} disabled={!data.state.aiConsent||sending||!message.trim()}>{sending?<LoaderCircle className="spin" size={20}/>:<Send size={20}/>}</button></form>
 <p className="chat-footnote">{sending?'Saving your message…':'Draft kept on this device. Sent conversation syncs across your devices.'}<br/>Full explanations by default. Summaries when you ask.</p></section>
 <aside><div className="card peach"><h3>Your practice, connected.</h3><p>Every tutor shortcut returns to this conversation. Your next lesson, permitted personal sources, saved reflections and previous feedback travel with your question.</p><ul className="plain-list"><li>Record your answer in Practice</li><li>Transcript and content review appear here automatically</li><li>Discuss one repair, then try it in your own words</li></ul><p className="small">Automatic review waits until independent practice ends. AI reads transcripts; it cannot judge spoken delivery.</p></div>{data.state.focus&&<div className="card"><span className="eyebrow">YOUR SAVED PRACTICE FOCUS</span><p>{data.state.focus}</p></div>}<button className="button secondary full" onClick={onPractice}>Back to my current step <ArrowRight size={17}/></button></aside></div>;
}
