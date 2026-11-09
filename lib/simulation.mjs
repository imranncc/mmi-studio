// Practice stations are restricted to the demo bank.
import {basePreparationSeconds,defaultResponseSeconds,testRoomStationSeconds,testRoomTransitionSeconds,testRoomRestSeconds} from './timing.mjs';
import {testRoomBank,bankStationIds} from './test-room-banks.mjs';
export const simulationIds = (count,stationIds,bankId='studio') => stationIds ?? bankStationIds(bankId).slice(0,count);
export const simulationRunning = s => s.rehearsal?.status === 'running';
export function simulationSettings(input={}) {
 const timingMode=input.timingMode??'unified';
 if(!['unified','split'].includes(timingMode))throw new Error('Choose a supported station timing mode.');
 const unified=timingMode==='unified';
 const count=Number(input.count ?? 8), preparationSeconds=Number(input.preparationSeconds ?? (unified?0:basePreparationSeconds)), responseSeconds=Number(input.responseSeconds ?? (unified?testRoomStationSeconds:defaultResponseSeconds)), restSeconds=Number(input.restSeconds ?? (unified?testRoomRestSeconds:300)), transitionSeconds=Number(input.transitionSeconds ?? (unified?testRoomTransitionSeconds:0));
 if(![1,2,8].includes(count)||!Number.isInteger(preparationSeconds)||preparationSeconds<0||preparationSeconds>300||(unified&&preparationSeconds!==0)||!Number.isInteger(responseSeconds)||responseSeconds<30||responseSeconds>(unified?1800:600)||!Number.isInteger(restSeconds)||restSeconds<0||restSeconds>900||!Number.isInteger(transitionSeconds)||transitionSeconds<0||transitionSeconds>60) throw new Error(unified?'Choose 1, 2 or 8 stations, a single 30–1800 second station window, 0–60 seconds between stations and 0–900 seconds of rest. Unified stations have no separate preparation timer.':'Choose 1, 2 or 8 stations, 0–300 seconds to think, 30–600 seconds to answer and 0–900 seconds of rest.');
 const bankId=input.bankId??'studio';if(!testRoomBank(bankId))throw new Error('Choose an available Test room question set.');
 const allowedIds=bankStationIds(bankId),stationIds=input.stationIds===undefined?simulationIds(count,undefined,bankId):input.stationIds;
 if(!Array.isArray(stationIds)||stationIds.length!==count||new Set(stationIds).size!==count||stationIds.some(id=>!allowedIds.includes(id)))throw new Error('Choose the requested number of different stations from your selected question set.');
 return {bankId,count,stationIds:[...stationIds],timingMode,preparationSeconds,responseSeconds,restSeconds:count<8?0:restSeconds,transitionSeconds,autoAdvance:unified,captureVideo:input.captureVideo!==false};
}
export function simulationTask(s) {
 const r=s.rehearsal;if(!simulationRunning(s))return null;
 if(r.transitionStartedAt!=null)return {kind:'sim-transition',id:'sim-transition',title:'Preparing your next station',chapter:'simulation'};
 if(r.index===4&&r.count===8&&!r.breakComplete&&r.restSeconds>0)return {kind:'sim-break',id:'sim-break',title:'Your middle rest station',chapter:'simulation'};
 return {kind:'sim-step',id:simulationIds(r.count,r.stationIds,r.bankId)[r.index],title:`Station ${r.index+1} of ${r.count}`,chapter:'simulation'};
}
export function advanceSimulation(s,active,at=Date.now()) {
 if(!active.simulationId)return;
 const r=s.rehearsal;
 if(!simulationRunning(s)||r.id!==active.simulationId||simulationIds(r.count,r.stationIds,r.bankId)[r.index]!==active.id||r.transitionStartedAt!=null)throw new Error('Simulation state does not match this recording.');
 r.recordingIds.push(active.recordingId);r.index++;
 if(r.index===r.count){r.status='completed';r.endedAt=at;}
 else if(r.autoAdvance){r.transitionStartedAt=at;}
}
export function completeSimulationTransition(s,at=Date.now()) {
 const r=s.rehearsal;
 if(!simulationRunning(s)||s.active||r.transitionStartedAt==null)throw new Error('There is no current station transition.');
 if(at<r.transitionStartedAt+(r.transitionSeconds??testRoomTransitionSeconds)*1000)throw new Error('The interval between stations is still running.');
 delete r.transitionStartedAt;
 // Start the rest from this confirmed transition, never from upload start or
 // from a client-supplied timestamp. Reloading cannot extend a saved deadline.
 if(r.index===4&&r.count===8&&!r.breakComplete&&r.restSeconds>0&&r.breakStartedAt==null)r.breakStartedAt=at;
}
export function completeSimulationBreak(s,at=Date.now(),skip=false) {
 const r=s.rehearsal;
 if(simulationTask(s)?.kind!=='sim-break'||s.active||r.breakStartedAt==null)throw new Error('There is no current rehearsal rest timer.');
 if(skip&&!(r.timingMode==='unified'&&r.autoAdvance))throw new Error('Skipping is not available for this saved rehearsal.');
 if(!skip&&at<r.breakStartedAt+r.restSeconds*1000)throw new Error('The rehearsal rest timer is still running.');
 r.breakComplete=true;r.breakEndedAt=at;if(skip)r.breakSkipped=true;
}
export function recordingDeadline(active) {
 // A unified timer is anchored to prompt opening. A later device permission,
 // delayed start-answer, refresh, or another device must never restart it.
 if(active.timingMode==='unified')return active.openedAt+active.responseSeconds*1000;
 return active.answerStartedAt ? active.answerStartedAt+active.responseSeconds*1000 : active.openedAt+(active.preparationSeconds+active.responseSeconds)*1000;
}
export const ownsRecording=(active,owner)=>!active?.recorderOwner||active.recorderOwner===owner;
