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
test('transient completion failure does not discard or fail a good answer',async()=>{
 const h=harness([error(503)]);assert.deepEqual(await deliverJob(saved,h.deps),{state:'retrying'});assert.equal(h.calls.length,1);assert.equal(h.removed,0);
});
