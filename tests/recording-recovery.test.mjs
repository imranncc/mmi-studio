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