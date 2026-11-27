import {writeFile,rename,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {runOnce} from './host.mjs'

export function connectionState(){
  let current
  return {
    attach(client){
      current=client
      client.once('closed',()=>{if(client===current)current=null})
    },
    get ready(){return !!current}
  }
}

// Sequence numbers travel with the heartbeat. A late response cannot replace
// newer local state, and receivers can reject out-of-order requests.
export function statusWriter(root,request){
  let issued=0, writes=Promise.resolve()
  async function update(ready){
    const sequence=++issued
    const entry={sequence,status:ready?'ready':'offline'}
    try{await request({action:'heartbeat',sequence,status:ready?'ready':'error'})}
    catch{entry.status='offline'}
    if(sequence!==issued)return
    writes=writes.catch(()=>{}).then(async()=>{
      const tmp=join(root,randomUUID()+'.tmp')
      try{
        await writeFile(tmp,JSON.stringify(entry),{mode:0o600,flag:'wx',flush:true})
        if(sequence===issued)await rename(tmp,join(root,'status.json'))
      }finally{await rm(tmp,{force:true})}
    })
    return writes
  }
  return update
}

export function startService({root,request,generate,ready=()=>true,interval=1000,
  maxDelay=30000,clock=globalThis,cycle=runOnce,preflight,onDiagnostic=()=>{}}){
  const update=statusWriter(root,request)
  let stopped=false,delay=interval,poll,heartbeat,work,pulse,draining
  function beat(){
    if(stopped)return
    pulse=update(ready()).catch(()=>onDiagnostic('status unavailable')).finally(()=>{
      if(!stopped)heartbeat=clock.setTimeout(beat,interval)
    })
  }
  function tick(){
    if(stopped)return
    work=Promise.resolve().then(async()=>{
      if(stopped)return
      if(!ready()){delay=interval;return}
      const result=await cycle({root,request,generate,preflight,heartbeat:false})
      if(result.state==='retrying')throw Error('Delivery pending')
      delay=interval
    }).catch(()=>{
      onDiagnostic('host unavailable')
      delay=Math.min(maxDelay,delay*2)
    }).finally(()=>{if(!stopped)poll=clock.setTimeout(tick,delay)})
  }
  beat()
  tick()
  return {stop(){
    if(!draining){
      stopped=true
      clock.clearTimeout(poll)
      clock.clearTimeout(heartbeat)
      draining=Promise.allSettled([work,pulse]).then(()=>update(false))
    }
    return draining
  }}
}
