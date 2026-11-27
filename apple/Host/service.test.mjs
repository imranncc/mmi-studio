import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {setImmediate as flush} from 'node:timers/promises'
import {connectionState,startService,statusWriter} from './service.mjs'

async function workspace(t){
  const root=await mkdtemp(join(tmpdir(),'mmi-service-'))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return root
}
test('old close and late offline response cannot reset current readiness',async t=>{
  const root=await workspace(t), state=connectionState()
  const a=new EventEmitter(), b=new EventEmitter()
  state.attach(a);state.attach(b);a.emit('closed')
  assert.equal(state.ready,true)
  const gate=Promise.withResolvers()
  let last=0,visible
  const update=statusWriter(root,async m=>{
    if(!m.sequence || m.sequence===1)await gate.promise
    if(last<m.sequence){last=m.sequence;visible=m.status}
  })
  const old=update(false)
  await update(state.ready)
  gate.resolve();await old
  assert.equal(visible,'ready')
  assert.equal(JSON.parse(await readFile(join(root,'status.json'))).status,'ready')
  b.emit('closed');assert.equal(state.ready,false)
})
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
