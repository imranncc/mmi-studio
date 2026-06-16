import test from 'node:test';
import assert from 'node:assert/strict';
import {testRoomBanks,bankStationIds} from '../lib/test-room-banks.mjs';
test('the public station catalogue lists eight IDs without reviewer material',()=>{
 assert.deepEqual(bankStationIds('studio'),Array.from({length:8},(_,i)=>'A0'+(i+1)));
 assert.deepEqual(bankStationIds('unknown'),[]);
 assert.doesNotMatch(JSON.stringify(testRoomBanks),/"(prompt|contract|coaching|scenario)":/);
});
