import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('the standalone course contains one fictional source and 46 complete cases',()=>{
 const pack=JSON.parse(readFileSync(new URL('../lib/pack-data.json',import.meta.url)));
 assert.deepEqual(Object.keys(pack.documents),['DEMO-01']);
 assert.deepEqual(pack.profiles.map(p=>p.id),['DEMO-01']);
 assert.equal(Object.keys(pack.cases).length,46);
 for(const c of Object.values(pack.cases))assert.ok(c.prompt.trim()&&c.contract);
});
