if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Local emulator only; synthetic bytes test bounded upload transport, not capture.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {initialState} from '../lib/flow.mjs';
const origin='http://127.0.0.1:5173',user='demo-1',owner=crypto.randomUUID(),other=crypto.randomUUID(),partSize=6*1024*1024;
const headers={Cookie:'mmi_demo=1',Origin:origin,'X-MMI-Recorder':owner};
const otherHeaders={...headers,'X-MMI-Recorder':other};
function sql(statement,params=[]){return JSON.parse(execFileSync('python3',['-c',`import sqlite3,json,sys\nfrom pathlib import Path\nc=sqlite3.connect(Path(__import__('os').environ['MMI_TEST_DATABASE']))\nc.row_factory=sqlite3.Row\nr=c.execute(sys.argv[1],json.loads(sys.argv[2]));out=[dict(x) for x in r.fetchall()] if r.description else [];c.commit();print(json.dumps(out))`,statement,JSON.stringify(params)],{encoding:'utf8'}));}
const tables=['coach_jobs','messages','attempts','sessions'];
const saved=Object.fromEntries(tables.map(t=>[t,sql(`SELECT * FROM ${t} WHERE user_id=?`,[user])]));
assert.equal(saved.sessions.length,1,'Open local preview once before this regression.');
async function request(body,{path='/api/recording-upload',status=200,identity=headers}={}){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{...identity,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const raw=await r.text();let d;try{d=JSON.parse(raw);}catch{d={error:raw};}assert.equal(r.status,status,`${path}: ${d.error||''}`);return d;}
const studio=body=>request(body,{path:'/api/studio'});
function patchState(update){const s=JSON.parse(sql('SELECT state FROM sessions WHERE user_id=?',[user])[0].state);Object.assign(s,update);sql('UPDATE sessions SET state=?,revision=revision+1 WHERE user_id=?',[JSON.stringify(s),user]);return s;}
async function put(token,part,bytes,status=200,identity=otherHeaders){const r=await fetch(`${origin}/api/recording-upload?uploadToken=${token}&part=${part}`,{method:'PUT',headers:{...identity,'Content-Type':'application/octet-stream'},body:bytes});const d=await r.json();assert.equal(r.status,status,d.error||'Unexpected part result');return d;}
try{
 for(const t of tables)sql(`DELETE FROM ${t} WHERE user_id=?`,[user]);
 sql('INSERT INTO sessions(user_id,state,revision,updated_at) VALUES (?,?,0,?)',[user,JSON.stringify(initialState()),Date.now()]);
 let b=await studio({action:'simulation-start',settings:{count:2}});b=await studio({action:'simulation-open'});
 const rid=b.state.active.recordingId,size=35*1024*1024+123;
 const metadata={action:'init',recordingId:rid,duration:479,mime:'video/mp4',size,technicalNote:'LOCAL QA ONLY: 35MiB synthetic chunk transport, not a playable learner recording.',recoverInterrupted:true,endInterruptedPractice:true};
 await request(metadata,{identity:otherHeaders,status:409});
 const expiredAt=Date.now()-481000;patchState({active:{...b.state.active,recorderOwner:owner,openedAt:expiredAt,answerStartedAt:expiredAt}});
 for(const change of [{recoverInterrupted:false},{recordingId:crypto.randomUUID()}])await request({...metadata,...change},{identity:otherHeaders,status:409});
 for(const change of [{endInterruptedPractice:false},{size:0},{size:64*1024*1024+1},{mime:'text/plain'},{duration:486},{kind:'other'}])await request({...metadata,...change},{identity:otherHeaders,status:400});
 await request(metadata,{identity:{...otherHeaders,Origin:'https://unrelated.invalid'},status:403});
 const initialized=await request(metadata,{identity:otherHeaders});assert.equal(initialized.partSize,partSize);assert.deepEqual(Object.keys(initialized).sort(),['partSize','uploadToken']);const token=initialized.uploadToken;
 const partStatus=partNumber=>request({action:'part-status',uploadToken:token,partNumber},{identity:otherHeaders});
 assert.deepEqual(await partStatus(1),{pending:true});
 await request({action:'part-status',uploadToken:token,partNumber:1},{identity:headers,status:409});
 await request({action:'part-status',uploadToken:token,partNumber:0},{identity:otherHeaders,status:400});
 await put(token,1,new Uint8Array(partSize),409,headers);
 await put(token,0,new Uint8Array(1),400);
 await put(token,99,new Uint8Array(1),400);
 await put(token,1,new Uint8Array(partSize+1),413);
 await put(token,1,new Uint8Array(partSize-1),413);
 await request({action:'complete',uploadToken:token,parts:[]},{identity:otherHeaders,status:400});
 const parts=[];
 for(let part=1,offset=0;offset<size;part++,offset+=partSize){
  const bytes=new Uint8Array(Math.min(partSize,size-offset));bytes.fill(part);
  const receipt=await put(token,part,bytes);assert.equal(receipt.partNumber,part);assert.equal(typeof receipt.etag,'string');parts.push(receipt);
  assert.deepEqual(await partStatus(part),receipt,'a small JSON request recovers the receipt after the upload response is lost');
  if(part===1){const retry=await put(token,part,bytes);assert.deepEqual(retry,receipt,'an acknowledged part is not uploaded again on retry');parts[0]=retry;}
 }
 assert.equal(parts.length,6);
 await request({action:'complete',uploadToken:token,parts:[...parts].reverse()},{identity:otherHeaders,status:400});
 await request({action:'complete',uploadToken:token,parts},{identity:headers,status:409});
 b=await request({action:'complete',uploadToken:token,parts},{identity:otherHeaders});
 assert.equal(b.state.active,null);assert.equal(b.state.rehearsal.status,'ended_early');assert.equal(b.state.rehearsal.transitionStartedAt,undefined);assert.deepEqual(b.state.rehearsal.recordingIds,[rid]);assert.equal(b.state.startedAt,null);assert.equal(b.next.kind,'welcome');
 const a=b.attempts.find(a=>a.id===rid);assert.equal(a.mode,'audio');assert.equal(a.duration,479);assert.equal(a.reviewOpen,true);assert.equal(a.audio_key,undefined);
 const first=await fetch(`${origin}/api/studio?action=audio&attempt=${rid}`,{headers:{...otherHeaders,Range:'bytes=0-15'}});assert.equal(first.status,206);assert.match(first.headers.get('content-range'),new RegExp('/'+size+'$'));assert.deepEqual(new Uint8Array(await first.arrayBuffer()),new Uint8Array(16).fill(1));
 const last=await fetch(`${origin}/api/studio?action=audio&attempt=${rid}`,{headers:{...otherHeaders,Range:`bytes=${size-16}-${size-1}`}});assert.equal(last.status,206);assert.deepEqual(new Uint8Array(await last.arrayBuffer()),new Uint8Array(16).fill(6));
 const count=b.attempts.length,endedAt=b.state.rehearsal.endedAt;
 b=await request({action:'complete',uploadToken:token,parts},{identity:otherHeaders});assert.equal(b.attempts.length,count);assert.equal(b.state.rehearsal.endedAt,endedAt);
 const initRetry=await request(metadata,{identity:otherHeaders});assert.equal(initRetry.alreadySaved,true);assert.equal(initRetry.data.attempts.length,count);
 const statusRetry=await partStatus(1);assert.equal(statusRetry.alreadySaved,true);assert.equal(statusRetry.data.attempts.length,count);
 // Normal owner upload does not require recovery flags and completes one station.
 b=await studio({action:'simulation-start',settings:{count:1}});b=await studio({action:'simulation-open'});
 const normalId=b.state.active.recordingId;
 const normal=await request({action:'init',recordingId:normalId,duration:1,mime:'audio/webm;codecs=opus',size:256});
 const normalPart=await put(normal.uploadToken,1,new Uint8Array(256),200,headers);
 b=await request({action:'complete',uploadToken:normal.uploadToken,parts:[normalPart]});assert.equal(b.state.rehearsal.status,'completed');assert.equal(b.state.active,null);
 // A stale upload cannot append media to an attempt explicitly logged as lost.
 b=await studio({action:'simulation-start',settings:{count:1}});b=await studio({action:'simulation-open'});
 const lostId=b.state.active.recordingId,lost=await request({action:'init',recordingId:lostId,duration:1,mime:'audio/webm',size:256});
 await studio({action:'technical-loss',recordingId:lostId,reason:'LOCAL QA ONLY: stale upload after explicit loss fixture.'});
 await put(lost.uploadToken,1,new Uint8Array(256),409,headers);
 await request({action:'complete',uploadToken:lost.uploadToken,parts:[{partNumber:1,etag:'unused'}]},{status:409});
 // Speaking drills use their assigned exercise and keep course state intact.
 const baselineIds=[];for(const exercise of ['B01','B02','B03','G01']){const id=crypto.randomUUID();baselineIds.push(id);sql('INSERT INTO attempts(id,user_id,exercise_id,attempt_no,mode,duration,created_at) VALUES (?,?,?,1,?,0,?)',[id,user,exercise,'technical_loss',Date.now()]);}
 const drillState=initialState();drillState.startedAt=1000;drillState.reviewed=baselineIds;drillState.completed=[...Array.from({length:7},(_,i)=>'L'+String(i+1).padStart(2,'0')),'recall'];for(let i=1;i<=10;i++)drillState.drills['D'+String(i).padStart(2,'0')]={checked:true};patchState(drillState);
 b=await studio();assert.equal(b.next.id,'S01');
 const drillId=crypto.randomUUID(),drill=await request({action:'init',kind:'drill',recordingId:drillId,duration:30,mime:'audio/webm',size:256});
 const drillPart=await put(drill.uploadToken,1,new Uint8Array(256),200,headers);
 b=await request({action:'complete',uploadToken:drill.uploadToken,parts:[drillPart]});assert.equal(b.attempts.find(a=>a.id===drillId).mode,'drill');assert.equal(b.attempts.find(a=>a.id===drillId).exercise_id,'S01');assert.equal(b.next.id,'S01');assert.equal(b.state.startedAt,1000);
 console.log('PASS: 35MiB recording across six bounded parts, byte-exact playback ranges, owner/origin/ID/size/duration guards, part retries, completion/init idempotence, expired recovery without new station, normal owner upload, closed-attempt protection and speaking-drill upload. Synthetic transport only.');
}finally{
 for(const t of tables)sql(`DELETE FROM ${t} WHERE user_id=?`,[user]);
 for(const t of [...tables].reverse())for(const row of saved[t]){const keys=Object.keys(row);sql(`INSERT INTO ${t} (${keys.join(',')}) VALUES (${keys.map(()=>'?').join(',')})`,keys.map(k=>row[k]));}
 console.log('Restored original local rows.');
}
