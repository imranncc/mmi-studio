import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliverJob} from './delivery.mjs';
const saved={id:'job',lease:'lease',text:'answer'};
const error=status=>Object.assign(new Error('connection'),{status});
function harness(replies=[]){
 const calls=[];let removed=0;
 return {calls,get removed(){return removed;},deps:{
  request:async body=>{calls.push(body);const next=replies.shift();if(next)throw next;},
  removePending:async()=>{removed++;}
 }};
}
test('successful delivery is complete and clears its durable retry',async()=>{
 const h=harness();assert.deepEqual(await deliverJob(saved,h.deps),{state:'completed'});
 assert.equal(h.removed,1);assert.equal(h.calls.length,1);assert.equal(h.calls[0].action,'complete');
});
for(const status of [400,409])test(`rejected completion ${status} explicitly fails the running request`,async()=>{
 const h=harness([error(status)]);
 assert.deepEqual(await deliverJob(saved,h.deps),{state:'rejected',status});
 assert.deepEqual(h.calls.map(c=>c.action),['complete','fail']);assert.equal(h.calls[1].reason,'error');assert.equal(h.removed,1);
});
test('missing operation is terminal without trying to complete it again',async()=>{
 const h=harness([error(404)]);assert.deepEqual(await deliverJob(saved,h.deps),{state:'rejected',status:404});
 assert.equal(h.calls.length,1);assert.equal(h.removed,1);
});
test('network error while reporting rejection preserves response for retry',async()=>{
 const h=harness([error(409),error(503)]);assert.deepEqual(await deliverJob(saved,h.deps),{state:'retrying'});assert.equal(h.removed,0);
});
test('transient completion failure does not discard or fail a good answer',async()=>{
 const h=harness([error(503)]);assert.deepEqual(await deliverJob(saved,h.deps),{state:'retrying'});assert.equal(h.calls.length,1);assert.equal(h.removed,0);
});
test('a persisted failure notice retries without replaying model work',async()=>{
 const h=harness([error(503)]),notice={...saved,kind:'failure',reason:'interrupted'};
 assert.deepEqual(await deliverJob(notice,h.deps),{state:'retrying'});assert.equal(h.removed,0);
 assert.deepEqual(await deliverJob(notice,h.deps),{state:'failed'});assert.equal(h.removed,1);
 assert.deepEqual(h.calls.map(c=>c.action),['fail','fail']);
});
test('retry after a failed local delete preserves the original reply',async()=>{
 let attempts=0
 const calls=[]
 const deps={request:async m=>calls.push(m),removePending:async()=>{if(!attempts++)throw Error('temporary storage failure')}}
 assert.equal((await deliverJob(saved,deps)).state,'retrying')
 assert.equal((await deliverJob(saved,deps)).state,'completed')
 assert.deepEqual(calls.map(x=>x.action),['complete','complete'])
 assert.deepEqual(calls[0],calls[1])
})
