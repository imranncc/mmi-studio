import assert from 'node:assert/strict';
assert.equal(process.env.MMI_DISPOSABLE_DEMO,'1');
const origin='http://127.0.0.1:5173';
const read=(id,query,extra={})=>fetch(origin+'/api/studio?action='+query,{headers:{Cookie:'mmi_demo='+id,...extra}});
const res=await read(1,'export');
assert.equal(res.status,200);
const data=await res.json();
assert.doesNotMatch(JSON.stringify(data),/"(audio_key|user_id|recorderOwner)":/);
const id=data.attempts.find(a=>a.recordingRetained).id;
for(const action of ['contract','audio']){
 const query=action+'&attempt='+id;
 assert.equal((await read(1,query)).status,200);
 assert.equal((await read(2,query)).status,404);
 assert.equal((await read(3,query)).status,401);
}
const invalid=await read(1,'audio&attempt='+id,{Range:'bytes=999999999-'});
assert.equal(invalid.status,416);
assert.match(invalid.headers.get('cache-control'),/no-store/);
const other=await read(2,'export');
assert.equal(other.status,200);
assert.deepEqual((await other.json()).attempts,[]);
assert.equal((await fetch(origin+'/demo/session?learner=1',{method:'POST',headers:{Origin:'https://foreign.invalid'}})).status,403);
console.log('PASS recording ownership, export isolation, invalid ranges and session origin');
async function progress(learner,status){
 const r=await fetch(origin+'/mcp',{method:'POST',headers:{Cookie:'mmi_demo='+learner,Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'get_learning_progress'}})});
 assert.equal(r.status,status);
 if(status===200)return JSON.parse((await r.json()).result.content[0].text);
}
await progress(3,401);
const before=await progress(2,200);
assert.deepEqual(await progress(2,200),before);
assert.ok(!before.state.startedAt);
assert.equal(before.next.kind,'welcome');
assert.deepEqual(before.attempts,[]);
console.log('PASS read-only progress leaves a new learner at the welcome screen');
