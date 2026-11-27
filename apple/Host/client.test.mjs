import {test} from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {openClient} from './client.mjs'

function fixture(stall=false){
  const child=new EventEmitter(), sent=[],signals=[]
  child.send=m=>sent.push(m)
  child.kill=s=>{signals.push(s);if(!stall)child.emit('exit')}
  const client=openClient(options=>{
    return child
  },{grace:10,timeout:100})
  return {client,child,sent,signals}
}
test('match replies and expire unanswered calls',async()=>{
  const {client,child,sent}=fixture()
  const a=client.request('a'), b=client.request('b'), c=client.request('c')
  child.emit('message',{id:sent[1].id,result:2})
  child.emit('message',{id:sent[0].id,result:1})
  assert.deepEqual(await Promise.all([a,b]),[1,2])
  await assert.rejects(c,/timed out/)
  assert.equal(client.pending,0)
})
