import test from 'node:test';
import assert from 'node:assert/strict';
import {canRecoverRecording,endRecoveredPractice} from '../lib/recording-recovery.mjs';
import {advanceSimulation,recordingDeadline,simulationSettings} from '../lib/simulation.mjs';
import {initialState,nextTask,simulationStartOpen,feedbackOpen} from '../lib/flow.mjs';

const oldOwner='11111111-1111-4111-8111-111111111111';
const newOwner='22222222-2222-4222-8222-222222222222';
const recordingId='33333333-3333-4333-8333-333333333333';
const unified=()=>({id:'A02',simulationId:'interrupted-run',recordingId,recorderOwner:oldOwner,timingMode:'unified',openedAt:1000,answerStartedAt:1000,preparationSeconds:0,responseSeconds:480});

test('a relaunched window can recover exactly the expired recording without resetting its deadline',()=>{
 const active=Object.freeze(unified()),snapshot=JSON.stringify(active),deadline=recordingDeadline(active);
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,deadline-1),false,'the original window retains exclusive control until its deadline');
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,deadline),true,'recovery becomes available at the original deadline');
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,deadline+86400000),true,'an app relaunched the following day can still save its device copy');
 assert.equal(JSON.stringify(active),snapshot,'eligibility must not mutate timing, ownership, or the active attempt');
});

test('recovery needs an explicit request and the exact current recording ID',()=>{
 const active=unified(),now=recordingDeadline(active);
 for(const requested of [false,undefined,null,0,1,'true','false'])assert.equal(canRecoverRecording(active,newOwner,recordingId,requested,now),false,`reject non-boolean consent ${String(requested)}`);
 for(const id of [undefined,null,'','44444444-4444-4444-8444-444444444444',`${recordingId} `])assert.equal(canRecoverRecording(active,newOwner,id,true,now),false,'an older or unrelated file cannot recover this attempt');
 assert.equal(canRecoverRecording(null,newOwner,recordingId,true,now),false);
 assert.equal(canRecoverRecording(undefined,newOwner,recordingId,true,now),false);
});

test('missing or malformed window identities cannot take the recovery path',()=>{
 const active=unified(),now=recordingDeadline(active);
 for(const owner of [undefined,null,'','not-a-window',newOwner.slice(0,-1),`${newOwner}x`,'z'.repeat(36),'-'.repeat(36),'a'.repeat(36),123,{}])assert.equal(canRecoverRecording(active,owner,recordingId,true,now),false,`reject invalid identity ${String(owner)}`);
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,now),true);
});

test('recovery uses the stored unified clock even if answerStartedAt changes',()=>{
 const active={...unified(),answerStartedAt:900000};
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,480999),false);
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,481000),true,'a delayed media start must not extend the recovery lockout');
});

test('legacy split recordings retain their original preparation and answer timing during recovery',()=>{
 const active={...unified(),timingMode:'split',preparationSeconds:120,responseSeconds:300};
 delete active.answerStartedAt;
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,420999),false);
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,421000),true);
 active.answerStartedAt=61000;
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,360999),false);
 assert.equal(canRecoverRecording(active,newOwner,recordingId,true,361000),true,'an explicitly started split answer keeps its saved response deadline');
});

function interruptedPractice(){
 const s=initialState();
 s.rehearsal={id:'interrupted-run',...simulationSettings({count:8}),status:'running',index:1,recordingIds:['previous-saved-answer'],recorderOwner:oldOwner,breakComplete:false};
 const active=unified();s.active=active;
 return {s,active};
}

test('saving the recovered station then ending the run preserves both answers and prevents unattended continuation',()=>{
 const {s,active}=interruptedPractice(),courseBefore={startedAt:s.startedAt,completed:[...s.completed],reviewed:[...s.reviewed]};
 const attempts=[{id:'previous-saved-answer',exercise_id:'A01',attempt_no:1,mode:'audio'},{id:recordingId,exercise_id:'A02',attempt_no:1,mode:'audio'}];
 advanceSimulation(s,active,900000);s.active=null;
 assert.equal(nextTask(s,attempts).kind,'sim-transition');
 endRecoveredPractice(s,active,true,900001);
 assert.equal(s.rehearsal.status,'ended_early');
 assert.equal(s.rehearsal.endedAt,900001);
 assert.equal(typeof s.rehearsal.endReason,'string');assert.ok(s.rehearsal.endReason.trim().length>0);
 assert.equal(s.rehearsal.transitionStartedAt,undefined);
 assert.equal(s.rehearsal.index,2);
 assert.deepEqual(s.rehearsal.recordingIds,['previous-saved-answer',recordingId]);
 assert.deepEqual({startedAt:s.startedAt,completed:s.completed,reviewed:s.reviewed},courseBefore,'extra-practice recovery must not advance or start the course');
 assert.equal(nextTask(s,attempts).kind,'welcome');
 assert.equal(simulationStartOpen(s,attempts),true,'the learner can choose another practice after recovery');
 assert.equal(feedbackOpen(s,attempts,attempts[1]),true,'the recovered response is available for review');
});

test('ending an interrupted run must be explicitly requested',()=>{
 const {s,active}=interruptedPractice();advanceSimulation(s,active,900000);s.active=null;
 const before=structuredClone(s);
 for(const requested of [false,undefined,null,0,'true']){
  endRecoveredPractice(s,active,requested,900001);
  assert.deepEqual(s,before,'normal saves must retain automatic circuit continuation');
 }
});

test('recovery ending cannot touch a course recording or an unrelated circuit',()=>{
 for(const active of [{id:'B01',recordingId},{...unified(),simulationId:'another-run'}]){
  const {s}=interruptedPractice(),before=structuredClone(s);
  endRecoveredPractice(s,active,true,900001);
  assert.deepEqual(s,before);
 }
 const s=initialState(),before=structuredClone(s);
 endRecoveredPractice(s,{id:'B01',recordingId},true,900001);
 assert.deepEqual(s,before);
});

test('a recovered final station remains completed rather than being relabelled incomplete',()=>{
 const s=initialState(),active={...unified(),id:'A01'};
 s.rehearsal={id:active.simulationId,...simulationSettings({count:1}),status:'running',index:0,recordingIds:[],recorderOwner:oldOwner};
 advanceSimulation(s,active,900000);
 const completed=structuredClone(s);
 endRecoveredPractice(s,active,true,900001);
 assert.deepEqual(s,completed);
 assert.equal(s.rehearsal.status,'completed');assert.deepEqual(s.rehearsal.recordingIds,[recordingId]);
});

test('an already ended run is not changed or re-ended by a retried recovery',()=>{
 const {s,active}=interruptedPractice();advanceSimulation(s,active,900000);s.active=null;endRecoveredPractice(s,active,true,900001);
 const ended=structuredClone(s);endRecoveredPractice(s,active,true,950000);
 assert.deepEqual(s,ended,'the original recorded end time and explanation remain stable');
});
