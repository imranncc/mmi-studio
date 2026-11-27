import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {openClient} from './client.mjs'

function fixture(stall=false){
  const child=new EventEmitter(), sent=[],signals=[]
  child.send=m=>sent.push(m)
  child.kill=s=>{signals.push(s);if(!stall)child.emit('exit')}
  const client=openClient(options=>{
    assert.deepEqual(Object.keys(options.env),['LANG'])
    return child
  },{grace:10,timeout:100})
  return {client,child,sent,signals}
}
test('resolve replies by ID, expire an unanswered call and refuse approval',async()=>{
  const {client,child,sent}=fixture()
  const a=client.request('a'), b=client.request('b'), c=client.request('c')
  child.emit('message',{id:sent[1].id,result:2})
  child.emit('message',{id:sent[0].id,result:1})
  child.emit('message',{id:3,method:'approve'})
  assert.equal(sent.at(-1).error.code,-32601)
  assert.deepEqual(await Promise.all([a,b]),[1,2])
  await assert.rejects(c,/timed out/)
  assert.equal(client.pending,0)
})
test('process exit rejects both callers once and ignores late replies',async()=>{
  const {client,child,sent}=fixture()
  const calls=Promise.allSettled([client.request('a'),client.request('b')])
  child.emit('exit')
  child.emit('message',{id:sent[0].id,result:'late'})
  assert.deepEqual((await calls).map(r=>r.status),['rejected','rejected'])
  assert.equal(client.pending,0)
})
