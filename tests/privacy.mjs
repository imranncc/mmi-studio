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