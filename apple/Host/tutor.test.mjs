import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {answer} from './tutor.mjs'
for (const mode of ['ordinary','foreign item','early completion','other learner','early valid','duplicate']) {
  test('only the current answer survives '+mode, async () => {
    const events = new EventEmitter()
    const send = (method,fields,threadId='demo') => events.emit('notification',{method,params:{threadId,...fields}})
    const emit = (turnId,text,thread,phase='final_answer') => send('item/completed',{turnId,item:{type:'agentMessage',id:turnId+phase,text,phase}},thread)
    const close = id => send('turn/completed',{turn:{id,status:'completed'}})
    const start = () => {
      if(mode==='early completion'){emit('old','past');close('old')}
      const write=()=>{
        if(mode==='foreign item') emit('old','past')
        if(mode==='other learner') emit('new','private marker','second')
        if(mode==='duplicate') emit('new','first version')
        emit('new','partial',undefined,'commentary')
        emit('new','current')
        close('new')
      }
      if(mode==='early valid')write()
      else setImmediate(write)
      return {turn:{id:'new'}}
    }
    assert.equal(await answer({events,start,threadId:'demo'}),'current')
    assert.equal(events.listenerCount('notification')+events.listenerCount('closed'),0)
  })
}
test('an early event flood fails closed',async()=>{
  const events=new EventEmitter()
  const start=()=>{
    for(let i=0;i<65;i++)events.emit('notification',{method:'item/completed',params:{threadId:'x',turnId:'t'}})
    return {turn:{id:'t'}}
  }
  await assert.rejects(answer({events,start,threadId:'x'}),/limit/)
  assert.equal(events.listenerCount('notification'),0)
})
test('a stalled turn is interrupted once',async()=>{
  const events=new EventEmitter(),ids=[]
  await assert.rejects(answer({events,threadId:'x',timeout:15,start:()=>({turn:{id:'x1'}}),interrupt:id=>ids.push(id)}),/deadline/)
  assert.deepEqual(ids,['x1'])
  assert.equal(events.listenerCount('notification'),0)
})
