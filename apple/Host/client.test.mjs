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
  await client.shutdown()
})
test('process exit rejects both callers once and ignores late replies',async()=>{
  const {client,child,sent}=fixture()
  const calls=Promise.allSettled([client.request('a'),client.request('b')])
  child.emit('exit')
  child.emit('message',{id:sent[0].id,result:'late'})
  assert.deepEqual((await calls).map(r=>r.status),['rejected','rejected'])
  assert.equal(client.pending,0)
})
test('separate chats by learner, isolate feedback and leave busy turns untouched',async()=>{
  const {child,client,sent}=fixture()
  let n=0,occupied=false
  child.send=m=>{
    sent.push(m)
    const respond=result=>child.emit('message',{id:m.id,result})
    const {threadId}=m.params
    if(m.method==='thread/start')return respond({id:String(++n),status:'idle'})
    if(m.method==='thread/status')return respond({id:threadId,status:occupied?'active':'idle'})
    assert.equal(m.method,'turn/start')
    assert.deepEqual(m.params.tools,[])
    respond({turn:{id:'turn'}})
    child.emit('message',{method:'item/completed',params:{threadId,turnId:'turn',item:{id:'a',type:'agentMessage',text:threadId}}})
    child.emit('message',{method:'turn/completed',params:{threadId,turn:{id:'turn',status:'completed'}}})
  }
  for(const [learner,action,id] of [['a','chat','1'],['b','chat','2'],['a','feedback','3'],['a','chat','1']]){
    assert.equal(await client.reply({learner,action,text:learner+action}),id)
  }
  occupied=true
  await assert.rejects(client.reply({learner:'a',text:'skip'}),/busy/)
  assert.equal(sent.at(-1).method,'thread/status')
  assert.equal(await client.reply({learner:'c',text:'ready'}),'4')
  await client.shutdown()
})
test('force shutdown only for a child that missed the deadline',async()=>{
  for(const stall of [true,false]){
    const {client,signals}=fixture(stall)
    await Promise.all([client.shutdown(),client.shutdown()])
    assert.deepEqual(signals,stall?['SIGTERM','SIGKILL']:['SIGTERM'])
  }
})
