if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// LOCAL EMULATOR ONLY. Synthetic files and accelerated local break timestamps.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
const origin='http://127.0.0.1:5173',recorder=crypto.randomUUID();
const cookie='mmi_demo=1',headers={Cookie:cookie,Origin:origin,'X-MMI-Recorder':recorder};
const note='LOCAL QA ONLY: synthetic software fixture, not a learner response or score.';
const wav=Buffer.alloc(44+8000*23);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
wav.writeUInt32LE(8000,24);wav.writeUInt32LE(8000,28);wav.writeUInt16LE(1,32);
wav.writeUInt16LE(8,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);wav.fill(128,44);
async function call(body,path='/api/studio',expected=200){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const d=await r.json();assert.equal(r.status,expected,`${body?.action||path}: ${d.error||r.status}`);return d;}
let d=await call({action:'consent',value:true}),n=0;const clock=d.state.startedAt;
while(d.next.kind!=='readout'&&n++<180){
 const task=d.next;
 if(process.argv.includes('--stop-at-guided')&&task.kind==='review'&&task.exercise==='G01'){console.log('PASS: lesson/drill/recall progression through first guided recording.');process.exit(0);}
 if(task.kind==='case'){
  d=await call({action:'begin-case',id:task.id});assert.equal(d.profiles.length,0);const id=d.state.active.recordingId;
  await call({action:'chat',message:'Protected QA',requestId:crypto.randomUUID()},'/api/coach',423);
  const f=new FormData();f.append('audio',new Blob([wav],{type:'audio/wav'}),'QA-synthetic.wav');f.append('duration','23');f.append('recordingId',id);f.append('technicalNote',note);
  const r=await fetch(origin+'/api/studio',{method:'POST',headers,body:f});assert.equal(r.status,200);d=await r.json();
  if(task.id.startsWith('E')){assert.equal(d.profiles.length,0);await call(null,'/api/studio?action=contract&attempt='+id,423);await call(null,'/api/studio?action=export',423);}
 }else if(task.kind==='review')d=await call({action:'review-complete',id:task.id,note});
 else if(task.kind==='lesson')d=await call({action:'complete-lesson',id:task.id});
 else if(task.kind==='drill'){
  if(task.id.startsWith('S')&&!d.attempts.some(a=>a.exercise_id===task.id&&a.mode==='drill')){const f=new FormData();f.append('kind','drill');f.append('audio',new Blob([wav],{type:'audio/wav'}),'QA-drill.wav');f.append('duration','23');f.append('recordingId',crypto.randomUUID());f.append('technicalNote',note);const r=await fetch(origin+'/api/studio',{method:'POST',headers,body:f});assert.equal(r.status,200);d=await r.json();}
  d=await call({action:'drill-note',id:task.id,note});if(task.id.startsWith('D'))assert.ok(d.next.drill.check);d=await call({action:'drill-check',id:task.id,reflection:note});
 }else if(task.kind==='recall')d=await call({action:'recall',notes:note,ids:[]});
 else if(task.kind==='warmup')d=await call({action:'warmup',note});
 else if(task.kind==='pause'){
  d=await call({action:'pause-start'});
  if(task.mandatory){await call({action:'pause-complete',acknowledgeEarly:true},'/api/studio',423);
   // Advance only this disposable SQLite row; never alter the OS clock or production.
   execFileSync('python3',['-c',`import sqlite3,json\nfrom pathlib import Path\nc=sqlite3.connect(Path(__import__('os').environ['MMI_TEST_DATABASE']))\nr=c.execute("SELECT state FROM sessions WHERE user_id='demo-1'").fetchone()\ns=json.loads(r[0]);s['pauses']['midpoint']['startedAt']-=301000\nc.execute("UPDATE sessions SET state=?,revision=revision+1 WHERE user_id='demo-1'",(json.dumps(s),));c.commit()`]);
  }
  d=await call({action:'pause-complete',acknowledgeEarly:true});
 }else if(task.kind==='exit-brief')d=await call({action:'exit-start',ready:true,exposed:false});
 else if(task.kind==='integrity'){
  // Exercise one authorized reserve; all original contracts stay closed until it saves.
  d=await call({action:'integrity',checked:true,losses:{E01:'LOCAL QA ONLY: simulate a corrupt original recording to test the authorized replacement.'}});
  assert.equal(d.next.id,'X01');assert.equal(d.learningOpen,false);
 }else throw Error('Unhandled '+task.kind);
 assert.equal(d.state.startedAt,clock);
}
assert.equal(d.next.kind,'readout');assert.equal(d.attempts.filter(a=>/^[BGTRE]/.test(a.exercise_id)&&a.mode==='audio').length,31);
assert.equal(d.attempts.filter(a=>a.mode==='drill').length,8);assert.equal(d.exitResult.status,'pending');
for(const a of d.attempts.filter(a=>/^E/.test(a.exercise_id)||a.exercise_id==='X01')){
 d=await call({action:'listener-rating',id:a.id,task:3,communication:'clear',source:'self',evidence:note,heard:true});
}
assert.equal(d.exitResult.status,'meets');assert.equal(d.exitResult.reviewStatus,'self-rated provisional');
const record=await call(null,'/api/studio?action=export');assert.equal(record.state.startedAt,clock);assert.ok(!JSON.stringify(record).includes('audio_key'));
console.log('PASS: complete API sequence, 31 required responses, 18 drills including eight saved speaking drills, protected exit, mandatory break rejection, one reserve, rating provenance and final export. All records synthetic; breaks accelerated locally.');
