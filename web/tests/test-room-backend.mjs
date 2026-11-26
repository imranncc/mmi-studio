if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Local emulator only. Backs up and restores the synthetic local user's rows.
// No production requests, learner records or model calls are used.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {initialState} from '../lib/flow.mjs';
const origin='http://127.0.0.1:5173',user='demo-1',owner=crypto.randomUUID();
const config={origin:'http://127.0.0.1:5173',secret:process.env.MMI_MOCK_SECRET};
assert.ok(config.secret,'Set a disposable MMI_MOCK_SECRET for the local emulator');
assert.equal(new URL(config.origin).hostname,'127.0.0.1');
function sql(statement,params=[]){return JSON.parse(execFileSync('python3',['-c',`import sqlite3,json,sys\nfrom pathlib import Path\nc=sqlite3.connect(Path(__import__('os').environ['MMI_TEST_DATABASE']))\nc.row_factory=sqlite3.Row\nr=c.execute(sys.argv[1],json.loads(sys.argv[2]));out=[dict(x) for x in r.fetchall()] if r.description else [];c.commit();print(json.dumps(out))`,statement,JSON.stringify(params)],{encoding:'utf8'}));}
const tables=['coach_jobs','messages','attempts','sessions'];
const saved=Object.fromEntries(tables.map(t=>[t,sql(`SELECT * FROM ${t} WHERE user_id=?`,[user])]));
const hostSaved=sql('SELECT * FROM bridge_hosts');
assert.equal(saved.sessions.length,1,'Open the local preview once before running this regression.');
const headers={Cookie:'mmi_demo=1',Origin:origin,'X-MMI-Recorder':owner};
async function call(body,path='/api/studio',expected=200,requestHeaders=headers){
 const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{...requestHeaders,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const d=await r.json();assert.equal(r.status,expected,`${path} ${body?.action||''}: ${d.error||''}`);return d;
}
const worker=(body,status=200)=>call(body,'/api/tutor-host',status,{'X-MMI-Host':config.secret});
async function claim(){await worker({action:'heartbeat',status:'ready'});return (await worker({action:'claim'})).job;}
function patchState(update){const s=JSON.parse(sql('SELECT state FROM sessions WHERE user_id=?',[user])[0].state);Object.assign(s,update);sql('UPDATE sessions SET state=?,revision=revision+1 WHERE user_id=?',[JSON.stringify(s),user]);return s;}
try{
 for(const t of tables)sql(`DELETE FROM ${t} WHERE user_id=?`,[user]);
 sql('INSERT INTO sessions(user_id,state,revision,updated_at) VALUES (?,?,0,?)',[user,JSON.stringify(initialState()),Date.now()]);
 let b=await call();assert.equal(b.next.kind,'welcome');
 for(const settings of [{count:1,stationIds:['B01']},{count:1,stationIds:['E01']},{count:2,stationIds:['A01','A01']},{count:3},{count:1,stationIds:['A09']}])await call({action:'simulation-start',settings},'/api/studio',400);
 b=await call({action:'simulation-start',settings:{count:1,stationIds:['A04'],captureVideo:false}});
 assert.equal(b.state.startedAt,null);assert.equal(b.next.id,'A04');assert.equal(b.next.kind,'sim-step');assert.equal(b.next.prompt,undefined);
 assert.equal(b.state.rehearsal.timingMode,'unified');assert.equal(b.state.rehearsal.preparationSeconds,0);assert.equal(b.state.rehearsal.responseSeconds,480);assert.equal(b.state.rehearsal.restSeconds,0);assert.equal(b.state.rehearsal.transitionSeconds,10);assert.equal(b.state.rehearsal.autoAdvance,true);assert.equal(b.state.rehearsal.ownedByThisWindow,true);assert.equal(b.state.rehearsal.recorderOwner,undefined);
 await call({action:'simulation-start',settings:{count:1}},'/api/studio',423);
 await call(null,'/api/studio?action=baseline-prompts',423);
 assert.equal((await call(null,'/api/studio?action=conversation')).protected,true);
 b=await call({action:'simulation-open'});assert.equal(b.next.id,'A04');assert.ok(b.next.prompt);assert.equal(b.profiles.length,0);
 assert.equal(b.state.active.preparationSeconds,0);assert.equal(b.state.active.responseSeconds,480);assert.equal(b.state.active.answerStartedAt,b.state.active.openedAt);assert.equal(b.state.active.timingMode,'unified');
 const rid=b.state.active.recordingId;
 b=await call({action:'start-answer',recordingId:rid});const answerStart=b.state.active.answerStartedAt;
 b=await call({action:'start-answer',recordingId:rid});assert.equal(b.state.active.answerStartedAt,answerStart);
 // A technical-loss fixture finishes the API circuit without creating a media
 // object. This is never represented as a real learner answer.
 b=await call({action:'technical-loss',reason:'LOCAL QA ONLY: synthetic test of the station completion path.'});
 assert.equal(b.state.rehearsal.status,'completed');assert.equal(b.next.kind,'welcome');assert.equal(b.state.startedAt,null);
 assert.equal(b.attempts[0].exercise_id,'A04');assert.equal(b.attempts[0].reviewOpen,true);assert.equal(b.learningOpen,false);assert.equal(b.profiles.length,0);
 const contract=await call(null,'/api/studio?action=contract&attempt='+rid);assert.match(contract.contract.provenance,/Trainer-authored/);
 await call(null,'/api/studio?action=baseline-prompts',423);
 await call(null,'/api/studio?action=document&id=DEMO-01',423);
 await call({action:'begin-case',id:'E01'},'/api/studio',423);
 // Substitute a clearly synthetic transcript locally to inspect the exact host
 // context, then return a synthetic transport result; no AI model is called.
 sql('UPDATE attempts SET mode=?,transcript=? WHERE id=?',['audio','I would ask my colleague what happened and agree on our next action.',rid]);
 await call({action:'consent',value:true});
 await worker({action:'heartbeat',status:'ready'});
 await call({action:'feedback',attempt:rid,requestId:crypto.randomUUID()},'/api/coach');
 const review=await claim();assert.equal(review.action,'feedback');
 const reviewInput=JSON.parse(review.work.input[0].content);
 assert.equal(reviewInput.reviewAuthorization.feedbackOpen,true);assert.equal(reviewInput.reviewAuthorization.baselineComplete,false);assert.equal(reviewInput.reviewAuthorization.exerciseId,'A04');
 await worker({action:'complete',job:review.id,lease:review.lease,text:JSON.stringify({task:2,whatWorked:'Asks for context.',contentPriority:'Name the next action.',evidence:'my colleague',explanation:'Specify the next step.',practiceNext:'Name one action.',uncertainty:'Synthetic transport fixture.',concern:false})});
 await call({action:'chat',attempt:rid,message:'LOCAL QA ONLY: Help me repair this recorded Test room answer.',requestId:crypto.randomUUID()},'/api/coach');
 const chat=await claim();assert.equal(chat.action,'chat');
 assert.match(chat.work.instructions,/"testRoomReviewOpen":true/);
 assert.match(chat.work.instructions,/"learningOpen":false/);
 assert.match(chat.work.instructions,/"personalSources":\[\]/);
 assert.match(chat.work.instructions,/"exerciseId":"A04"/);assert.match(chat.work.instructions,/"stationSeconds":480/);assert.match(chat.work.instructions,/"timingMode":"unified"/);
 assert.match(chat.work.instructions,/review of the completed Test room responses supplied here is authorized/);
 assert.ok(!chat.work.instructions.includes('Only orientation/equipment logistics are permitted at this stage.'));
 await worker({action:'complete',job:chat.id,lease:chat.lease,text:'LOCAL QA ONLY: authorized A-station repair fixture.'});
 for(const settings of [{bankId:'unknown',count:1,stationIds:['A01']},{bankId:'studio',count:1,stationIds:['E01']}])await call({action:'simulation-start',settings},'/api/studio',400);
 // Starting the course afterwards retains its own untouched baseline and clock.
 b=await call({action:'start',aiConsent:true});assert.equal(b.next.id,'B01');const courseClock=b.state.startedAt;
 b=await call({action:'begin-case',id:'B01'});assert.equal(b.state.active.responseSeconds,240);assert.equal(b.state.active.preparationSeconds,120);
 patchState({active:{...JSON.parse(sql('SELECT state FROM sessions WHERE user_id=?',[user])[0].state).active,responseSeconds:240}});
 b=await call();assert.equal(b.state.active.responseSeconds,240,'legacy in-progress timing must not migrate');
 await call({action:'simulation-start',settings:{count:1}},'/api/studio',423);
 b=await call({action:'technical-loss',reason:'LOCAL QA ONLY: synthetic baseline transport fixture.'});
 const baselineId=b.attempts.find(a=>a.exercise_id==='B01').id;
 await call(null,'/api/studio?action=contract&attempt='+baselineId,423);
 b=await call({action:'simulation-start',settings:{count:2,stationIds:['A08','A03']}});assert.equal(b.next.id,'A08');
 b=await call({action:'simulation-end'});assert.equal(b.next.id,'B02');assert.equal(b.state.startedAt,courseClock);
 assert.equal(b.state.rehearsalHistory[0].recordingIds[0],rid);assert.equal(b.state.rehearsal.status,'ended_early');
 // A second signed-in device can see the same session but cannot steal an
 // automatically advancing circuit or its next question.
 b=await call({action:'simulation-start',settings:{count:8}});
 const otherHeaders={...headers,'X-MMI-Recorder':crypto.randomUUID()};
 const other=await call(null,'/api/studio',200,otherHeaders);assert.equal(other.state.rehearsal.ownedByThisWindow,false);
 for(let i=0;i<8;i++){
  assert.equal(b.next.kind,'sim-step');assert.equal(b.next.id,'A'+String(i+1).padStart(2,'0'));
  await call({action:'simulation-open'},'/api/studio',409,otherHeaders);
  b=await call({action:'simulation-open'});const active=b.state.active;
  await call({action:'simulation-abandon',confirmAbandoned:true},'/api/studio',409,otherHeaders);
  assert.equal(active.answerStartedAt,active.openedAt);assert.equal(active.responseSeconds,480);
  await call({action:'start-answer',recordingId:active.recordingId},'/api/studio',409,otherHeaders);
  b=await call({action:'start-answer',recordingId:active.recordingId});assert.equal(b.state.active.answerStartedAt,active.openedAt);
  if(i===0){
   // Synthetic bytes test transport above the old 25MiB limit. This is NOT a
   // playable recording or an assertion that camera capture has succeeded.
   const form=new FormData();form.append('recordingId',active.recordingId);form.append('duration','480');form.append('audio',new Blob([new Uint8Array(26*1024*1024)],{type:'video/webm'}),'LOCAL-QA-transport.webm');
   const response=await fetch(origin+'/api/studio',{method:'POST',headers,body:form});const body=await response.text();assert.equal(response.status,200,body.slice(0,300)||'large multipart transport failed');b=JSON.parse(body);
  }else b=await call({action:'technical-loss',reason:'LOCAL QA ONLY: synthetic automatic circuit timer fixture.'});
  if(i<7){
   assert.equal(b.next.kind,'sim-transition');assert.equal(b.state.active,null);assert.equal(b.next.prompt,undefined);
   assert.equal(b.state.rehearsal.index,i+1);const transition=b.state.rehearsal.transitionStartedAt;assert.ok(transition);
   await call({action:'simulation-open'},'/api/studio',409);
   await call({action:'simulation-transition-complete'},'/api/studio',409,otherHeaders);
   await call({action:'simulation-transition-complete'},'/api/studio',423);
   const read=await call();assert.equal(read.state.rehearsal.transitionStartedAt,transition,'refresh must not reset transition');
   patchState({rehearsal:{...read.state.rehearsal,recorderOwner:owner,transitionStartedAt:Date.now()-10001}});
   b=await call({action:'simulation-transition-complete'});
   if(i===3){
    assert.equal(b.next.kind,'sim-break');assert.equal(b.state.rehearsal.restSeconds,120);const started=b.state.rehearsal.breakStartedAt;assert.ok(started);
    b=await call({action:'simulation-break-start'});assert.equal(b.state.rehearsal.breakStartedAt,started);
    await call({action:'simulation-break-complete'},'/api/studio',409,otherHeaders);
    await call({action:'simulation-break-skip'},'/api/studio',409,otherHeaders);
    await call({action:'simulation-break-complete'},'/api/studio',423);
    patchState({rehearsal:{...b.state.rehearsal,recorderOwner:owner,breakStartedAt:Date.now()-120001}});
    b=await call({action:'simulation-break-complete'});assert.equal(b.state.rehearsal.breakComplete,true);assert.equal(b.state.rehearsal.breakSkipped,undefined);
   }
  }
 }
 assert.equal(b.state.rehearsal.status,'completed');assert.equal(b.state.rehearsal.recordingIds.length,8);assert.equal(b.next.id,'B02');assert.equal(b.state.startedAt,courseClock);assert.equal(b.state.rehearsal.transitionStartedAt,undefined);
 // Explicit rest skip is a practice option and is recorded as a variation.
 b=await call({action:'simulation-start',settings:{count:8}});
 patchState({rehearsal:{...b.state.rehearsal,recorderOwner:owner,index:4,breakStartedAt:Date.now()}});
 b=await call({action:'simulation-break-skip'});assert.equal(b.state.rehearsal.breakSkipped,true);assert.equal(b.next.id,'A05');
 b=await call({action:'simulation-end'});
 // A lost window can be explicitly abandoned without stealing a station or
 // deleting its recordings. Confirmation and no-active-recording are required.
 b=await call({action:'simulation-start',settings:{count:2}});
 await call({action:'simulation-abandon'},'/api/studio',400,otherHeaders);
 b=await call({action:'simulation-abandon',confirmAbandoned:true},'/api/studio',200,otherHeaders);assert.equal(b.state.rehearsal.status,'ended_early');assert.match(b.state.rehearsal.endReason,/abandoned/);assert.equal(b.next.id,'B02');assert.equal(b.state.startedAt,courseClock);
 // Relaunching the native wrapper loses sessionStorage ownership but can retain
 // the IndexedDB media file. An expired attempt can save that original file
 // under a fresh window ID, then end the interrupted run without auto-opening
 // another station. These bytes test transport only, never actual capture.
 b=await call({action:'simulation-start',settings:{count:2}});
 b=await call({action:'simulation-open'});
 const recoveredId=b.state.active.recordingId;
 const recoveryForm=({recover=true,end=true,id=recoveredId,duration='10'}={})=>{
  const f=new FormData();f.append('recordingId',id);f.append('duration',duration);
  f.append('audio',new Blob([new Uint8Array(256)],{type:'video/webm'}),'LOCAL-QA-recovered-transport.webm');
  f.append('technicalNote','LOCAL QA ONLY: synthetic app-relaunch recovery fixture.');
  if(recover)f.append('recoverInterrupted','true');if(end)f.append('endInterruptedPractice','true');return f;
 };
 async function recoveredUpload(settings,expected){
  const response=await fetch(origin+'/api/studio',{method:'POST',headers:otherHeaders,body:recoveryForm(settings)});
  const result=await response.json();assert.equal(response.status,expected,result.error||'Unexpected recovery response');return result;
 }
 await recoveredUpload({},409);
 const expiredAt=Date.now()-841000;
 patchState({active:{...b.state.active,recorderOwner:owner,openedAt:expiredAt,answerStartedAt:expiredAt}});
 const recoveryBefore=await call();
 assert.equal(recoveryBefore.state.active.openedAt,expiredAt);
 await recoveredUpload({recover:false},409);
 await recoveredUpload({end:false},400);
 await recoveredUpload({id:crypto.randomUUID()},409);
 await recoveredUpload({duration:'846'},400);
 b=await call();assert.equal(b.state.active.recordingId,recoveredId);assert.equal(b.state.active.openedAt,expiredAt);assert.equal(b.state.rehearsal.index,0,'rejected recovery must not advance the circuit');
 b=await recoveredUpload({},200);
 assert.equal(b.state.active,null);assert.equal(b.state.rehearsal.status,'ended_early');assert.equal(b.state.rehearsal.transitionStartedAt,undefined);
 assert.deepEqual(b.state.rehearsal.recordingIds,[recoveredId]);assert.equal(b.state.rehearsal.index,1);assert.equal(b.next.id,'B02');assert.equal(b.state.startedAt,courseClock);
 const recovered=b.attempts.find(a=>a.id===recoveredId);assert.equal(recovered.mode,'audio');assert.equal(recovered.duration,10);assert.equal(recovered.reviewOpen,true);
 const recoveryEndedAt=b.state.rehearsal.endedAt,recoveryCount=b.attempts.length;
 b=await recoveredUpload({},200);assert.equal(b.attempts.length,recoveryCount);assert.equal(b.state.rehearsal.endedAt,recoveryEndedAt,'a network retry cannot duplicate the answer or change the end time');
 // Genuine loss has the same explicit end-and-unlock behavior; a stale screen
 // cannot log loss against a newer active recording ID.
 b=await call({action:'simulation-start',settings:{count:2}});b=await call({action:'simulation-open'});
 const lostId=b.state.active.recordingId,lossReason='LOCAL QA ONLY: interrupted app with no retained file fixture.';
 await call({action:'technical-loss',recordingId:lostId,reason:lossReason,endInterruptedPractice:true},'/api/studio',409,otherHeaders);
 patchState({active:{...b.state.active,recorderOwner:owner,openedAt:expiredAt,answerStartedAt:expiredAt}});
 await call({action:'technical-loss',recordingId:crypto.randomUUID(),reason:lossReason,endInterruptedPractice:true},'/api/studio',409,otherHeaders);
 b=await call();assert.equal(b.state.active.recordingId,lostId);assert.equal(b.state.rehearsal.index,0);
 b=await call({action:'technical-loss',recordingId:lostId,reason:lossReason,endInterruptedPractice:true},'/api/studio',200,otherHeaders);
 assert.equal(b.state.active,null);assert.equal(b.state.rehearsal.status,'ended_early');assert.equal(b.state.rehearsal.transitionStartedAt,undefined);assert.deepEqual(b.state.rehearsal.recordingIds,[lostId]);
 assert.equal(b.attempts.find(a=>a.id===lostId).mode,'technical_loss');assert.equal(b.next.id,'B02');assert.equal(b.state.startedAt,courseClock);
 // Previously saved ownerless split circuits still use their saved settings.
 patchState({rehearsal:{id:crypto.randomUUID(),count:2,index:0,preparationSeconds:120,responseSeconds:240,restSeconds:0,status:'running',recordingIds:[],breakComplete:false}});
 b=await call({action:'simulation-open'});assert.equal(b.state.active.answerStartedAt,undefined);assert.equal(b.state.active.preparationSeconds,120);assert.equal(b.state.active.responseSeconds,240);
 b=await call({action:'technical-loss',reason:'LOCAL QA ONLY: legacy manual split circuit fixture.'});assert.equal(b.next.kind,'sim-step');assert.equal(b.next.id,'A02');assert.equal(b.state.rehearsal.transitionStartedAt,undefined);
 b=await call({action:'simulation-end'});
 patchState({exitStarted:true});await call({action:'simulation-start',settings:{count:1}},'/api/studio',423);
 console.log('PASS: unified 0/480 default, 10-second server-guarded transitions, 120-second midpoint rest, explicit tracked skip, automatic eight-station completion, same-device ownership, expired-window recovery and loss ending with stale-ID protection, idempotent recovered upload, 26MiB multipart transport, legacy timing, protected banks, practice tutor authorization and unchanged course clock. Local synthetic transport fixtures only.');
}finally{
 for(const t of tables)sql(`DELETE FROM ${t} WHERE user_id=?`,[user]);
 for(const t of [...tables].reverse())for(const row of saved[t]){const keys=Object.keys(row);sql(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,keys.map(k=>row[k]));}
 sql('DELETE FROM bridge_hosts');for(const row of hostSaved){const keys=Object.keys(row);sql(`INSERT INTO bridge_hosts (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,keys.map(k=>row[k]));}
 console.log('Restored the original local rows and host fixture.');
}
