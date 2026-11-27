import {randomUUID} from 'node:crypto'
import {answer} from './tutor.mjs'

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
  async function reply({learner,text,action='chat'}){
    if(!learner||!text||!['chat','feedback'].includes(action))throw Error('Invalid tutor input')
    if(busy.has(learner))throw Error('Session busy')
    busy.add(learner)
    try{
      const saved=action==='chat' && sessions.get(learner)
      const thread=saved ? await request('thread/status',{threadId:saved}) :
        await request('thread/start',{transient:true,tools:[]})
      if(thread?.status!=='idle'||!thread.id||(saved&&saved!==thread.id) ||
         (!saved&&[...sessions.values()].includes(thread.id)))throw Error('Session busy')
      const threadId=thread.id
      if(action==='chat')sessions.set(learner,threadId)
      return await answer({events:child,threadId,timeout,
        start:()=>request('turn/start',{threadId,text,tools:[],approvalPolicy:'never'}),
        interrupt:turnId=>request('turn/interrupt',{threadId,turnId})})
    }finally{busy.delete(learner)}
  }
  async function stopChild(){
    stopping=true
    disconnect()
    if(child.exitCode!=null)return
    child.kill('SIGTERM')
    let timer
    try{
      await Promise.race([exited,new Promise(resolve=>{
        timer=setTimeout(()=>{child.kill('SIGKILL');resolve()},grace)
      })])
    }finally{clearTimeout(timer)}
  }
  function shutdown(){return shutdownResult??=stopChild()}
  return {request,reply,shutdown,get pending(){return pending.size}}
}
