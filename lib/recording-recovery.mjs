import {recordingDeadline} from './simulation.mjs';

// A recovered file may finish the original expired attempt. It cannot create a
// fresh opportunity, extend a clock, or take over a live recording window.
export function canRecoverRecording(active,owner,recordingId,requested,now=Date.now()){
 return !!active&&requested===true&&typeof owner==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(owner)&&active.recordingId===recordingId&&Number.isFinite(recordingDeadline(active))&&now>=recordingDeadline(active);
}
export function endRecoveredPractice(s,active,requested,at=Date.now()){
 if(requested!==true||!active.simulationId||s.rehearsal?.id!==active.simulationId||s.rehearsal.status!=='running')return;
 s.rehearsal.status='ended_early';s.rehearsal.endedAt=at;s.rehearsal.endReason='Interrupted practice ended after recording recovery.';delete s.rehearsal.transitionStartedAt;
 s.variations.push({at,kind:'interrupted_practice_ended',simulationId:active.simulationId,note:s.rehearsal.endReason});
}
