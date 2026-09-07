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