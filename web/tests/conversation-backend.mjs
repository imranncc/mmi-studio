if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Local emulator only. Synthetic transport fixtures; no model or production calls.
// Temporarily changes this emulator's synthetic rows, then restores them exactly.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:5173',user='demo-1';
const config={origin:'http://127.0.0.1:5173',secret:process.env.MMI_MOCK_SECRET};
assert.ok(config.secret,'Set a disposable MMI_MOCK_SECRET for the local emulator');
assert.equal(new URL(config.origin).hostname,'127.0.0.1');
function sql(statement,params=[]){return JSON.parse(execFileSync('python3',['-c',`import sqlite3,json,sys\nfrom pathlib import Path\nc=sqlite3.connect(Path(__import__('os').environ['MMI_TEST_DATABASE']))\nc.row_factory=sqlite3.Row\nr=c.execute(sys.argv[1],json.loads(sys.argv[2]));out=[dict(x) for x in r.fetchall()] if r.description else [];c.commit();print(json.dumps(out))`,statement,JSON.stringify(params)],{encoding:'utf8'}));}
const tables=['sessions','attempts','messages','coach_jobs'];
const saved=Object.fromEntries(tables.map(t=>[t,sql(`SELECT * FROM ${t} WHERE user_id=?`,[user])]));
assert.equal(saved.sessions.length,1);
const hostSaved=sql('SELECT * FROM bridge_hosts');
let state=JSON.parse(saved.sessions[0].state);
const setState=(changes={})=>{state={...state,...changes};sql('UPDATE sessions SET state=?,revision=revision+1 WHERE user_id=?',[JSON.stringify(state),user]);};
const response={task:2,whatWorked:'Names the concern.',contentPriority:'Clarify the next action.',evidence:'my colleague',explanation:'The next step needs specificity.',practiceNext:'Name one action in your words.',uncertainty:'Synthetic transcript fixture; delivery not assessed.',concern:false};
async function call(body,path='/api/coach',expected=200,headers={Cookie:'mmi_demo=1',Origin:origin}){
 const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const raw=await r.text();let d;try{d=JSON.parse(raw);}catch{d={error:raw};}
 assert.equal(r.status,expected,`${path} ${body?.action||''}: ${d.error||raw.slice(0,120)}`);return d;
}
const worker=(body,status=200)=>call(body,'/api/tutor-host',status,{'X-MMI-Host':config.secret});
const chat=(message,extra={})=>({action:'chat',message:'QA conversation fixture: '+message,requestId:crypto.randomUUID(),...extra});
const claim=async()=>{await worker({action:'heartbeat',status:'ready'});return (await worker({action:'claim'})).job;};
try{
 setState({aiConsent:true,active:null,hiddenProfiles:[],corrections:{},coachEpoch:(state.coachEpoch||0)+10});
 sql("UPDATE coach_jobs SET status='failed' WHERE user_id=? AND status IN ('queued','running')",[user]);
 sql('UPDATE attempts SET transcript=?,feedback=? WHERE user_id=?',['Earlier synthetic response.',JSON.stringify(response),user]);
 await worker({action:'heartbeat',status:'ready'});
 const one=chat('first question'),two=chat('second question'),three=chat('third future question');
 const accepted=await call(one);assert.equal(accepted.status,'queued');assert.equal(accepted.jobId,one.requestId);
 assert.equal((await call(one)).jobId,one.requestId);
 await call({...one,message:'different'},'/api/coach',409);
 let conversation=await call(null,'/api/studio?action=conversation');
 assert.equal(conversation.messages.filter(m=>m.id===one.requestId+':user').length,1);
 assert.equal(conversation.messages.find(m=>m.id===one.requestId+':user').content,one.message);
 await call(two);await call(three);
 const first=await claim();assert.equal(first.id,one.requestId);
 assert.equal((await worker({action:'claim'})).job,null,'one host job may run at a time');
 setState({focus:'A harmless new practice reflection'});
 await worker({action:'complete',job:first.id,lease:first.lease,text:'QA first assistant reply.'});
 await worker({action:'complete',job:first.id,lease:first.lease,text:'Must never duplicate the reply.'});
 const second=await claim();assert.equal(second.id,two.requestId);
 const secondContext=JSON.stringify(second.work.input);
 assert.ok(secondContext.includes('QA first assistant reply.'));
 assert.ok(!secondContext.includes(three.message),'future queued question must not enter current context');
 await worker({action:'complete',job:second.id,lease:second.lease,text:'QA second assistant reply.'});
 const third=await claim();assert.equal(third.id,three.requestId);
 await worker({action:'complete',job:third.id,lease:third.lease,text:'QA third assistant reply.'});
 conversation=await call(null,'/api/studio?action=conversation');
 assert.equal(conversation.messages.filter(m=>m.id===one.requestId+':user').length,1);
 assert.equal(conversation.messages.filter(m=>m.id===one.requestId+':assistant').length,1);

 const privacy=await call(chat('privacy invalidation'));const privateJob=await claim();
 setState({hiddenProfiles:['QA-hidden-record'],coachEpoch:state.coachEpoch+1});
 await worker({action:'complete',job:privateJob.id,lease:privateJob.lease,text:'Should not appear'},409);
 await worker({action:'fail',job:privateJob.id,lease:privateJob.lease});
 assert.equal((await call(null,'/api/coach?job='+privacy.jobId)).status,'failed');
 setState({hiddenProfiles:[],coachEpoch:state.coachEpoch+1});
 const selected=saved.attempts.find(a=>a.audio_key&&a.mode==='audio');assert.ok(selected);
 await call(chat('source transcript invalidation',{attempt:selected.id}));const stale=await claim();
 sql('UPDATE attempts SET transcript=? WHERE id=?',['Changed synthetic response.',selected.id]);
 await worker({action:'complete',job:stale.id,lease:stale.lease,text:'Should not appear'},409);
 await worker({action:'fail',job:stale.id,lease:stale.lease});

 await call(chat('protected boundary'));const protectedJob=await claim();
 setState({active:{id:'P01',attempt:1,recordingId:crypto.randomUUID()},coachEpoch:state.coachEpoch+1});
 conversation=await call(null,'/api/studio?action=conversation');assert.equal(conversation.protected,true);assert.deepEqual(conversation.messages,[]);assert.deepEqual(conversation.attempts,[]);
 await worker({action:'complete',job:protectedJob.id,lease:protectedJob.lease,text:'Should not appear'},409);
 await worker({action:'fail',job:protectedJob.id,lease:protectedJob.lease});
 setState({active:null,coachEpoch:state.coachEpoch+1});

 const target=crypto.randomUUID();
 sql('INSERT INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,audio_key,mime,created_at) VALUES (?,?,?,?,?,?,?,?,?)',[target,user,'G01',999,'audio',10,selected.audio_key,selected.mime,Date.now()]);
 const auto=await call({action:'sync-practice'});assert.equal(auto.queued,1);
 const autoId=auto.jobs.find(j=>j.attempt===target&&j.action==='transcribe').id;
 assert.equal((await call({action:'sync-practice'})).queued,0);
 const attached=await call(chat('discuss my recorded answer',{attempt:target,lessonId:'L01'}));
 const {runOnce}=await import('../../apple/Host/host.mjs');
 const {localTransport}=await import('../../apple/Host/transport.mjs');
 const {mkdtemp,readFile,rm}=await import('node:fs/promises');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const root=await mkdtemp(join(tmpdir(),'studio-audio-'));
 const send=localTransport({port:5173,session:config.secret});
 const transcript='I would speak with my colleague and clarify the concern.';
 let lost=true,generations=0;
 try{
  const cycle=()=>runOnce({root,request:async m=>{
   const answer=await send(m);
   if(m.action==='complete'&&lost){lost=false;throw Error('lost acknowledgement')}
   return answer;
  },generate:async(job,file)=>{
   assert.equal(job.id,autoId,'attached answer transcription precedes chat');
   assert.ok((await readFile(file)).length);
   generations++;
   return transcript;
  }});
  assert.equal((await cycle()).state,'retrying');
  assert.equal((await cycle()).state,'completed');
  assert.equal(generations,1);
 }finally{await rm(root,{recursive:true,force:true})}
 const attachedJob=await claim();assert.equal(attachedJob.id,attached.jobId);
 assert.ok(attachedJob.work.instructions.includes('I would speak with my colleague'));
 assert.ok(attachedJob.work.instructions.includes('"done":true'));
 await worker({action:'complete',job:attachedJob.id,lease:attachedJob.lease,text:'QA answer-specific tutoring reply.'});
 const feedback=await claim();assert.equal(feedback.action,'feedback','host schedules follow-on case feedback');
 const reviewInput=JSON.parse(feedback.work.input[0].content);
 assert.equal(reviewInput.reviewAuthorization.feedbackOpen,true);
 assert.equal(reviewInput.reviewAuthorization.baselineComplete,true,'reviewer receives authoritative completion instead of guessing from old tutor history');
 await worker({action:'complete',job:feedback.id,lease:feedback.lease,text:JSON.stringify(response)});
 conversation=await call(null,'/api/studio?action=conversation');
 const reviewed=conversation.attempts.find(a=>a.id===target);assert.equal(reviewed.transcript,transcript);
 assert.equal(conversation.attempts.filter(a=>a.id===target).length,1);
 const otherProfile=await call(null,'/api/studio?action=conversation',200,{Cookie:'mmi_demo=2',Origin:origin});
 assert.ok(!JSON.stringify(otherProfile).includes(transcript));
 assert.ok(!JSON.stringify(otherProfile).includes('QA answer-specific tutoring reply.'));
 console.log('PASS one transcript and private tutoring reply after a lost acknowledgement');
 assert.equal(reviewed.feedback.communication,'not_assessed');
 assert.equal((await call({action:'sync-practice'})).queued,0);

 // A refused/ungrounded review is a terminal validation failure, never an HTTP
 // 500 retried forever while every following learner question waits behind it.
 sql('UPDATE attempts SET feedback=NULL WHERE id=?',[target]);
 const invalid=await call({action:'feedback',attempt:target,requestId:crypto.randomUUID()});
 const invalidJob=await claim();assert.equal(invalidJob.id,invalid.jobId);
 await worker({action:'complete',job:invalidJob.id,lease:invalidJob.lease,text:JSON.stringify({...response,task:null,evidence:''})},400);
 assert.equal((await call(null,'/api/coach?job='+invalid.jobId)).status,'failed');
 const afterInvalid=await call(chat('a failed review must not block this question'));
 const nextAfterInvalid=await claim();assert.equal(nextAfterInvalid.id,afterInvalid.jobId);
 await worker({action:'complete',job:nextAfterInvalid.id,lease:nextAfterInvalid.lease,text:'QA queue remains usable.'});
 sql('UPDATE attempts SET feedback=? WHERE id=?',[JSON.stringify(response),target]);

 const drill=crypto.randomUUID();sql('INSERT INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,audio_key,mime,created_at) VALUES (?,?,?,?,?,?,?,?,?)',[drill,user,'S01',999,'drill',10,selected.audio_key,selected.mime,Date.now()]);
 await call({action:'sync-practice'});const failedAuto=await claim();assert.equal(failedAuto.action,'transcribe');
 await worker({action:'fail',job:failedAuto.id,lease:failedAuto.lease});
 assert.equal((await call({action:'sync-practice'})).queued,0,'failed auto work never silently retries');
 await call({action:'transcribe',attempt:drill,requestId:crypto.randomUUID()});const retry=await claim();
 await worker({action:'complete',job:retry.id,lease:retry.lease,text:'My short speaking repair.'});
 assert.equal((await claim()),null,'speaking drill has no case feedback contract');

 for(let i=0;i<45;i++)sql('INSERT INTO messages(id,user_id,role,content,created_at) VALUES (?,?,?,?,?)',[crypto.randomUUID(),user,'user','QA history '+i,Date.now()+i]);
 assert.ok((await call(null,'/api/studio?action=conversation')).messages.length>40);
 const longQueued=await call(chat('queue lifetime'));
 sql('UPDATE coach_jobs SET created_at=created_at-? WHERE id=?',[20*60*1000,longQueued.jobId]);
 assert.equal((await call(null,'/api/coach?job='+longQueued.jobId)).status,'queued');
 const old=await claim();assert.equal(old.id,longQueued.jobId);
 await worker({action:'complete',job:old.id,lease:old.lease,text:'QA queued wait did not consume processing allowance.'});
 console.log('PASS: immediate durable send, replay idempotency, sequential fresh context, benign-progress completion, privacy/transcript/protected rejection, attached transcript dependency, automatic once-only processing and feedback, explicit failed retry, drill transcription, complete history and separate queued/running lifetime. Synthetic fixtures only; no model calls.');
}finally{
 // Restore exactly the existing synthetic session; never touch production.
 execFileSync('python3',['-c',`import sqlite3,json,sys\nfrom pathlib import Path\nc=sqlite3.connect(Path(__import__('os').environ['MMI_TEST_DATABASE']))\nsaved=json.loads(sys.argv[1]);user=sys.argv[2];host=json.loads(sys.argv[3])\nwith c:\n for table,rows in saved.items():\n  c.execute('DELETE FROM '+table+' WHERE user_id=?',(user,))\n  for row in rows:\n   names=list(row);c.execute('INSERT INTO '+table+' ('+','.join(names)+') VALUES ('+','.join('?' for _ in names)+')',[row[k] for k in names])\n c.execute('DELETE FROM bridge_hosts')\n for row in host:\n  names=list(row);c.execute('INSERT INTO bridge_hosts ('+','.join(names)+') VALUES ('+','.join('?' for _ in names)+')',[row[k] for k in names])`,JSON.stringify(saved),user,JSON.stringify(hostSaved)]);
}
