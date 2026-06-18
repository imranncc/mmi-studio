import test from 'node:test';
import assert from 'node:assert/strict';
import {testRoomBanks,bankStationIds,isTestRoomStation} from '../lib/test-room-banks.mjs';
import {simulationSettings,advanceSimulation,completeSimulationTransition,completeSimulationBreak} from '../lib/simulation.mjs';
import {initialState,nextTask,feedbackOpen,learningOpen} from '../lib/flow.mjs';
test('the demo publishes only metadata for eight distinct stations',()=>{
 assert.deepEqual(testRoomBanks.map(b=>b.id),['studio']);
 assert.deepEqual(Object.keys(testRoomBanks[0]).sort(),['description','id','prefix','subtitle','title']);
 const ids=bankStationIds('studio');
 assert.equal(new Set(ids).size,8);
 assert.ok(ids.every(isTestRoomStation));
 assert.deepEqual(bankStationIds('unknown'),[]);
});
test('the requested pair retains its order',()=>{
 assert.deepEqual(simulationSettings({count:2,stationIds:['A08','A01']}).stationIds,['A08','A01']);
});
test('reject hidden, unknown and duplicate stations',()=>{
 for(const input of [{bankId:'unknown'},{count:1,stationIds:['E01']},{count:1,stationIds:['Z01']},{count:2,stationIds:['A01','A01']}])assert.throws(()=>simulationSettings(input));
});
test('the demo circuit preserves the clock and protects review',()=>{
 const s=initialState(),a=[];s.rehearsal={id:'demo',...simulationSettings({bankId:'studio'}),status:'running',index:0,recordingIds:[],breakComplete:false};
 let at=1000;
 for(const [i,id] of bankStationIds('studio').entries()){
  assert.equal(nextTask(s,a).id,id);assert.equal(s.rehearsal.responseSeconds,480);
  const active={id,simulationId:'demo',recordingId:'answer-'+id};advanceSimulation(s,active,at);a.push({id:active.recordingId,exercise_id:id,attempt_no:1});
  if(i<7){assert.equal(feedbackOpen(s,a,a[0]),false);assert.equal(nextTask(s,a).kind,'sim-transition');at+=10000;completeSimulationTransition(s,at);if(i===3){assert.equal(nextTask(s,a).kind,'sim-break');assert.throws(()=>completeSimulationBreak(s,at+119999));at+=120000;completeSimulationBreak(s,at);}}
 }
 assert.equal(s.rehearsal.status,'completed');assert.equal(nextTask(s,a).kind,'welcome');assert.equal(s.startedAt,null);assert.equal(learningOpen(s,a),false);assert.equal(feedbackOpen(s,a,a[0]),true);
});
