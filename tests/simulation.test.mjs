import test from 'node:test';
import assert from 'node:assert/strict';
import {simulationSettings,simulationTask,advanceSimulation,completeSimulationTransition,completeSimulationBreak,recordingDeadline,ownsRecording} from '../lib/simulation.mjs';
import {initialState,nextTask,learningOpen,feedbackOpen,simulationStartOpen} from '../lib/flow.mjs';
import {basePreparationSeconds,baseResponseSeconds,answerMultiplier,defaultResponseSeconds,testRoomBaseStationSeconds,testRoomStationSeconds,testRoomTransitionSeconds,testRoomRestSeconds} from '../lib/timing.mjs';
const baseline=['B01','B02','B03'].map(exercise_id=>({exercise_id,id:exercise_id,attempt_no:1,mode:'audio'}));
test('new Test room uses one combined station window while course timing stays split',()=>{
 assert.equal(basePreparationSeconds,120);assert.equal(baseResponseSeconds,240);assert.equal(defaultResponseSeconds,240);
 assert.equal(answerMultiplier,1);assert.equal(testRoomBaseStationSeconds,480);assert.equal(testRoomStationSeconds,480);
 assert.equal(testRoomTransitionSeconds,10);assert.equal(testRoomRestSeconds,120);
 const settings=simulationSettings();
 assert.equal(settings.timingMode,'unified');assert.equal(settings.preparationSeconds,0);assert.equal(settings.responseSeconds,480);
 assert.equal(settings.transitionSeconds,10);assert.equal(settings.restSeconds,120);assert.equal(settings.autoAdvance,true);
 assert.equal(recordingDeadline({openedAt:1000,...settings}),481000);
 assert.equal(simulationSettings({responseSeconds:480}).responseSeconds,480,'custom station time is not multiplied twice');
 assert.equal(recordingDeadline({openedAt:1000,preparationSeconds:120,responseSeconds:240}),361000,'existing active stations remain unchanged');
 const split=simulationSettings({timingMode:'split',preparationSeconds:60,responseSeconds:240});assert.equal(split.preparationSeconds,60);assert.equal(split.responseSeconds,240);assert.equal(split.autoAdvance,false);
});
test('simulation settings stay bounded and keep short rehearsal free of a phantom rest',()=>{
 assert.equal(simulationSettings({count:1}).restSeconds,0);assert.equal(simulationSettings({count:2}).restSeconds,0);
 for(const settings of [{count:10},{responseSeconds:1801},{responseSeconds:29},{preparationSeconds:1},{preparationSeconds:-1},{restSeconds:Infinity},{count:8.5},{transitionSeconds:61},{transitionSeconds:-1},{timingMode:'unknown'},{timingMode:'split',responseSeconds:601}])assert.throws(()=>simulationSettings(settings));
});
test('selected trainer stations retain their order and cannot refer to protected banks',()=>{
 const config=simulationSettings({count:2,stationIds:['A08','A03']});
 const s=initialState();s.rehearsal={id:'chosen',...config,status:'running',index:0,recordingIds:[]};
 assert.equal(nextTask(s,[]).id,'A08');
 advanceSimulation(s,{id:'A08',simulationId:'chosen',recordingId:'chosen-1'},1000);
 assert.equal(nextTask(s,[]).kind,'sim-transition');completeSimulationTransition(s,11000);
 assert.equal(nextTask(s,[]).id,'A03');
 advanceSimulation(s,{id:'A03',simulationId:'chosen',recordingId:'chosen-2'});
 assert.equal(s.rehearsal.status,'completed');
 for(const stationIds of [['B01'],['E01'],['X01'],['A09'],['A01','A01'],[],['A01',false],'A01','',false,null])assert.throws(()=>simulationSettings({count:1,stationIds}));
 assert.throws(()=>simulationSettings({count:2,stationIds:['A01','A01']}));
 const single=simulationSettings({count:1,stationIds:['A04']});
 s.rehearsal={id:'single',...single,status:'running',index:0,recordingIds:[]};
 assert.equal(nextTask(s,[]).id,'A04');
 advanceSimulation(s,{id:'A04',simulationId:'single',recordingId:'only-answer'});
 assert.equal(s.rehearsal.status,'completed');assert.equal(nextTask(s,[]).kind,'welcome');
});
test('standalone Test room works before starting the course and returns to welcome',()=>{
 const s=initialState(),a=[];
 assert.equal(nextTask(s,a).kind,'welcome');
 assert.equal(simulationStartOpen(s,a),true);
 s.rehearsal={id:'standalone',...simulationSettings({count:2}),status:'running',index:0,recordingIds:[],breakComplete:false};
 for(const id of ['A01','A02']){
  assert.equal(nextTask(s,a).kind,'sim-step');assert.equal(nextTask(s,a).id,id);
  s.active={id,attempt:1,recordingId:'file-'+id,simulationId:'standalone'};
  assert.equal(nextTask(s,a).kind,'case','a real recording takes precedence over welcome');
  assert.equal(nextTask(s,a).active,true);
  assert.equal(simulationStartOpen(s,a),false);
  const active=s.active;advanceSimulation(s,active);s.active=null;
  a.push({id:active.recordingId,exercise_id:id,attempt_no:1,mode:'audio'});
  if(id==='A01'){assert.equal(feedbackOpen(s,a,a[0]),false);assert.equal(nextTask(s,a).kind,'sim-transition');completeSimulationTransition(s,s.rehearsal.transitionStartedAt+10000);}
 }
 assert.equal(s.rehearsal.status,'completed');
 assert.equal(s.startedAt,null,'practice must not start the 24-hour course clock');
 assert.deepEqual(s.completed,[]);assert.deepEqual(s.reviewed,[]);
 assert.equal(nextTask(s,a).kind,'welcome');
 assert.equal(simulationStartOpen(s,a),true);
 assert.equal(feedbackOpen(s,a,a[0]),true,'completed A recordings can be reviewed before baseline');
 assert.equal(learningOpen(s,a),false,'A recordings cannot unlock course material');
 assert.equal(feedbackOpen(s,a,{exercise_id:'B01'}),false,'baseline feedback remains sealed');
 assert.equal(feedbackOpen(s,a,{exercise_id:'E01'}),false,'exit feedback remains sealed');
 s.startedAt=1000;assert.equal(nextTask(s,a).id,'B01','standalone practice cannot replace the baseline');
});
test('direct practice does not interrupt active recordings, running circuits or protected exit blocks',()=>{
 const s=initialState();
 s.startedAt=1000;assert.equal(simulationStartOpen(s,[]),true,'no baseline completion prerequisite');
 s.active={id:'B01'};assert.equal(simulationStartOpen(s,[]),false);
 s.active=null;s.rehearsal={status:'running'};assert.equal(simulationStartOpen(s,[]),false);
 s.rehearsal={status:'completed'};s.exitStarted=true;assert.equal(simulationStartOpen(s,[]),false);
 const exit=Array.from({length:10},(_,i)=>({id:'exit-'+i,exercise_id:'E'+String(i+1).padStart(2,'0'),attempt_no:1}));
 assert.equal(simulationStartOpen(s,exit),false,'technical integrity review still protects the exit block');
 s.integrityClosed=true;assert.equal(simulationStartOpen(s,exit),true);
});
test('ending an unstarted-course rehearsal restores welcome without advancing the curriculum',()=>{
 const s=initialState();s.rehearsal={id:'run',status:'ended_early',index:1,recordingIds:['saved-A01']};
 const a=[{id:'saved-A01',exercise_id:'A01',attempt_no:1}];
 assert.equal(nextTask(s,a).kind,'welcome');assert.equal(s.startedAt,null);
 assert.equal(feedbackOpen(s,a,a[0]),true);assert.equal(learningOpen(s,a),false);
});
test('eight-station automatic circuit enforces transitions and midpoint rest, then resumes course',()=>{
 const s=initialState();s.startedAt=1;s.reviewed=baseline.map(a=>a.id);s.rehearsal={id:'run',...simulationSettings(),status:'running',index:0,recordingIds:[],breakComplete:false};
 const a=[...baseline],order=[];let clock=1000;
 for(let i=0;i<8;i++){
  const n=nextTask(s,a);order.push(n.id);assert.equal(n.kind,'sim-step');assert.equal(feedbackOpen(s,a,a[0]),false);
  const active={id:n.id,recordingId:'file-'+i,simulationId:'run'};advanceSimulation(s,active,clock);a.push({id:active.recordingId,exercise_id:n.id,attempt_no:1,mode:'audio'});
  if(i<7){
   assert.equal(nextTask(s,a).kind,'sim-transition');assert.equal(learningOpen(s,a),false);assert.equal(s.rehearsal.transitionStartedAt,clock);
   assert.throws(()=>completeSimulationTransition(s,clock+9999),/still running/);assert.equal(s.rehearsal.transitionStartedAt,clock);
   clock+=10000;completeSimulationTransition(s,clock);assert.equal(s.rehearsal.transitionStartedAt,undefined);
   assert.throws(()=>completeSimulationTransition(s,clock),/no current/);
   if(i===3){assert.equal(nextTask(s,a).kind,'sim-break');assert.equal(s.rehearsal.breakStartedAt,clock);assert.throws(()=>completeSimulationBreak(s,clock+119999),/still running/);clock+=120000;completeSimulationBreak(s,clock);assert.equal(s.rehearsal.breakEndedAt,clock);}
  }
  clock+=480000;
 }
 assert.deepEqual(order,['A01','A02','A03','A04','A05','A06','A07','A08']);assert.equal(s.rehearsal.status,'completed');assert.equal(s.rehearsal.recordingIds.length,8);assert.equal(s.rehearsal.transitionStartedAt,undefined,'no final phantom transition');assert.equal(nextTask(s,a).id,'L01');assert.equal(learningOpen(s,a),true);assert.equal(feedbackOpen(s,a,a.at(-1)),true);assert.equal(s.exitStarted,false);
});
test('rest is full length by default and an explicit skip is tracked only for new unified runs',()=>{
 const s=initialState();s.rehearsal={id:'run',...simulationSettings(),status:'running',index:4,breakComplete:false,breakStartedAt:1000};
 assert.throws(()=>completeSimulationBreak(s,1001),/still running/);assert.equal(s.rehearsal.breakComplete,false);
 completeSimulationBreak(s,1001,true);assert.equal(s.rehearsal.breakSkipped,true);assert.equal(s.rehearsal.breakEndedAt,1001);assert.equal(nextTask(s,[]).id,'A05');
 s.rehearsal={status:'running',count:8,index:4,restSeconds:300,breakStartedAt:1000};
 assert.throws(()=>completeSimulationBreak(s,1001,true),/not available/);assert.throws(()=>completeSimulationBreak(s,300999),/still running/);completeSimulationBreak(s,301000);assert.equal(nextTask(s,[]).id,'A05');
});
test('legacy saved rehearsal remains manual with its existing split clock and rest',()=>{
 const s=initialState();s.rehearsal={id:'old',count:8,index:0,preparationSeconds:120,responseSeconds:300,restSeconds:300,status:'running',recordingIds:[],breakComplete:false};
 for(let i=0;i<4;i++){const task=nextTask(s,[]);assert.equal(task.kind,'sim-step');advanceSimulation(s,{id:task.id,simulationId:'old',recordingId:'old-'+i},1000+i);}
 assert.equal(s.rehearsal.transitionStartedAt,undefined);assert.equal(nextTask(s,[]).kind,'sim-break');assert.equal(s.rehearsal.breakStartedAt,undefined,'old runs retain their explicit rest-start');
 assert.equal(recordingDeadline({openedAt:1000,preparationSeconds:120,responseSeconds:300}),421000);
});
test('early-ended rehearsal preserves history without counting toward the exit test',()=>{const s=initialState();s.startedAt=1;s.reviewed=baseline.map(a=>a.id);s.rehearsal={id:'run',status:'ended_early',index:2,recordingIds:['r1','r2']};assert.equal(simulationTask(s),null);assert.equal(nextTask(s,baseline).id,'L01');assert.equal(learningOpen(s,baseline),true);});
test('device ownership and absolute response deadlines cannot reset on refresh',()=>{const a={openedAt:1000,preparationSeconds:120,responseSeconds:480,recorderOwner:'first'};assert.equal(recordingDeadline(a),601000);a.answerStartedAt=61000;assert.equal(recordingDeadline(a),541000);assert.equal(ownsRecording(a,'first'),true);assert.equal(ownsRecording(a,'second'),false);assert.equal(ownsRecording(a,null),false);assert.equal(ownsRecording({openedAt:1},null),true);});
test('an unrelated or duplicate save cannot advance a rehearsal',()=>{const s=initialState();s.rehearsal={id:'run',...simulationSettings(),status:'running',index:0,recordingIds:[]};advanceSimulation(s,{id:'B01',recordingId:'old'});assert.equal(s.rehearsal.index,0);assert.throws(()=>advanceSimulation(s,{id:'A02',simulationId:'run',recordingId:'wrong'}));assert.throws(()=>advanceSimulation(s,{id:'A01',simulationId:'another-run',recordingId:'wrong'}));});

test('unified prompt-open deadline survives delayed permission, reload and contradictory answer start',()=>{
 const active={timingMode:'unified',openedAt:1000,answerStartedAt:1000,preparationSeconds:0,responseSeconds:480,recorderOwner:'desktop'};
 assert.equal(recordingDeadline(active),481000);assert.equal(recordingDeadline({...active,answerStartedAt:90000}),481000);
 assert.equal(recordingDeadline(JSON.parse(JSON.stringify(active))),481000);assert.equal(ownsRecording(active,'phone'),false);assert.equal(ownsRecording(active,'desktop'),true);
 const run={recorderOwner:'desktop'};assert.equal(ownsRecording(run,'phone'),false);assert.equal(ownsRecording(run,'desktop'),true);assert.equal(ownsRecording({status:'running'},'phone'),true,'legacy ownerless run remains usable');
});
