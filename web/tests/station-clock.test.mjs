import test from 'node:test';
import assert from 'node:assert/strict';
import {simulationSettings} from '../lib/simulation.mjs';
test('the standalone station clock distinguishes study and rehearsal timing',()=>{
 const split=simulationSettings({count:1,timingMode:'split'}),unified=simulationSettings({count:1});
 assert.deepEqual([split.preparationSeconds,split.responseSeconds],[120,240]);
 assert.deepEqual([unified.preparationSeconds,unified.responseSeconds],[0,480]);
 assert.throws(()=>simulationSettings({count:3}));
});
