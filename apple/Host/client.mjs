import {randomUUID} from 'node:crypto'

// The caller supplies a disposable IPC transport, never the user's tutor process.
export function openClient(launch,{timeout=2000,grace=500}={}) {
  const child=launch({env:{LANG:'en_US.UTF-8'},stdio:['ignore','ignore','ignore','ipc']})
  const pending=new Map(), sessions=new Map(), busy=new Set()
  let closed=false, stopping=false, end, shutdownResult
  const exited=new Promise(resolve=>{ end=resolve })
  function settle(id,error,value){
    const slot=pending.get(id)
    if(!slot)return
    pending.delete(id)
    clearTimeout(slot.timer)
    if(error)slot.reject(new Error(error))
    else slot.resolve(value)
  }
  function disconnect(){
    if(closed)return
    closed=true
    for(const id of pending.keys())settle(id,'Local tutor unavailable')
    child.emit('closed')
    sessions.clear()
  }
  child.once('exit',()=>{disconnect();end()})
  child.once('error',disconnect)
  child.once('disconnect',disconnect)
  child.on('message',m=>{
    if(closed || !m)return
    if(m.method){
      if(m.id!=null){
        try{child.send({id:m.id,error:{code:-32601,message:'Tool access denied'}})}catch{disconnect()}
      }else child.emit('notification',m)
      return
    }
    settle(m.id,m.error?'Tutor rejected request':null,m.result)
  })
  function request(method,params={}){
    if(closed||stopping)return Promise.reject(Error('Local tutor unavailable'))
    const id=randomUUID()
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>settle(id,'Tutor request timed out'),timeout)
      pending.set(id,{resolve,reject,timer})
      try{child.send({id,method,params},error=>{if(error)settle(id,'Request failed')})}
      catch{settle(id,'Request failed')}
    })
  }
  }
  return {request,get pending(){return pending.size}}
}
