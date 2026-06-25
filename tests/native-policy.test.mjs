import test from 'node:test';
import assert from 'node:assert/strict';
import {parseContentFeedback,nativeJobOpen} from '../lib/native-policy.mjs';
const transcript='I would ask them privately what happened.';
const assessment={task:2,whatWorked:'A private conversation',contentPriority:'Clarify the next step',evidence:'ask them privately',explanation:'Find context before acting',practiceNext:'Add one follow-up step',uncertainty:'Transcript only',concern:false};
test('content feedback retains exact evidence and excludes delivery claims',()=>{
 const result=parseContentFeedback(JSON.stringify({...assessment,communication:'excellent',source:'official school score'}),transcript,'Demo tutor',100);
 assert.equal(result.communication,'not_assessed');assert.equal(result.source,'AI-coach provisional');assert.equal(result.at,100);
});
test('unsupported quotes, empty evidence and malformed scoring are rejected',()=>{
 for(const patch of [{evidence:''},{evidence:'invented passage'},{task:'3'},{task:4},{concern:'false'},{explanation:null}])assert.throws(()=>parseContentFeedback(JSON.stringify({...assessment,...patch}),transcript,'Demo tutor'));
});
test('native jobs bind account, revision and ten-minute validity',()=>{
 const job={user_id:'a',state_revision:4,created_at:1000};
 assert.equal(nativeJobOpen(job,'a',4,1500),true);
 assert.equal(nativeJobOpen(job,'b',4,1500),false);
 assert.equal(nativeJobOpen(job,'a',5,1500),false);
 assert.equal(nativeJobOpen(job,'a',4,601001),false);
 assert.equal(nativeJobOpen(job,'a',4,999),false);
});
