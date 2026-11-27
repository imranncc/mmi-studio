import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {answer} from './tutor.mjs'
for (const mode of ['ordinary','foreign item','other learner']) {
  test('only the current answer survives '+mode, async () => {
    const events = new EventEmitter()
    const send = (method,fields,threadId='demo') => events.emit('notification',{method,params:{threadId,...fields}})
    const emit = (turnId,text,thread,phase='final_answer') => send('item/completed',{turnId,item:{type:'agentMessage',id:turnId+phase,text,phase}},thread)
    const close = id => send('turn/completed',{turn:{id,status:'completed'}})
    const start = () => {
      const write=()=>{
        if(mode==='foreign item') emit('old','past')
        if(mode==='other learner') emit('new','private marker','second')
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
