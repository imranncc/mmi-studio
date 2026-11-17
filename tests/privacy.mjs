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