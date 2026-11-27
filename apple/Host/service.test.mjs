import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setImmediate as flush} from 'node:timers/promises'
import {startService,statusWriter} from './service.mjs'

async function workspace(t){
  const root=await mkdtemp(join(tmpdir(),'mmi-service-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return root
}
test('a blocked poll permits heartbeats and shutdown drains the current write',async t=>{
  const root=await workspace(t), gate=Promise.withResolvers(), seen=[]
  let count=0
  const second=Promise.withResolvers()
  const host=startService({root,interval:8,request:async m=>{
    seen.push(m.status);if(seen.length===3)second.resolve()
  },cycle:async()=>{count++;await gate.promise;return {state:'completed'}}})
  await second.promise
  const draining=host.stop()
  assert.equal(count,1)
  gate.resolve()
  await draining
  assert.deepEqual(seen,['ready','ready','ready','error'])
})
