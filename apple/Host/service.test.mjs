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
test('back off, cap and reset after a successful poll without logging sensitive details',async t=>{
  const root=await workspace(t), queue=new Map(),log=[]
  let count=0
  const clock={setTimeout(fn,ms){queue.set(fn,ms);return fn},clearTimeout(fn){queue.delete(fn)}}
  const host=startService({root,interval:10,maxDelay:50,clock,onDiagnostic:m=>log.push(m),
    request:async()=>{throw Error('SENSITIVE_MARKER')},cycle:async()=>{
      if(++count<5)throw Error('SENSITIVE_MARKER')
      return {state:'idle'}
    }})
  for(const expected of [20,40,50,50,10]){
    await flush()
    const tick=[...queue.keys()].find(f=>f.name==='tick')
    assert.equal(queue.get(tick),expected)
    if(count<5){queue.delete(tick);tick()}
  }
  await host.stop()
  assert.equal(queue.size,0)
  assert.doesNotMatch(log.join('')+await readFile(join(root,'status.json'),'utf8'),/SENSITIVE_MARKER/)
})
test('shutdown waits for an in-flight result to reach disk before restart',async t=>{
  const root=await workspace(t)
  const started=Promise.withResolvers(), release=Promise.withResolvers()
  const job={id:'demo',lease:'current',action:'chat'}
  const request=async m=>{
    if(m.action==='claim')return {job}
    if(m.action==='complete')throw Error('offline')
  }
  const host=startService({root,request,generate:async()=>{
    started.resolve()
    await release.promise
    return 'fixture result'
  }})
  await started.promise
  const drained=host.stop()
  release.resolve()
  await drained
  const pending=JSON.parse(await readFile(join(root,'pending.json')))
  assert.equal(pending.text,'fixture result')
  const {runOnce}=await import('./host.mjs')
  const recovered=await runOnce({root,request:async m=>{
    assert.equal(m.action,'complete')
    assert.equal(m.text,'fixture result')
  }})
  assert.equal(recovered.state,'completed')
})
