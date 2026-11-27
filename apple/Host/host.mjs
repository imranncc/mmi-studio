import {mkdir,readFile,writeFile,rename,rm,mkdtemp} from 'node:fs/promises'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {saveRecordingDownload} from './recording-download.mjs'
import {deliverJob} from './delivery.mjs'

// One cycle of the local host. The caller owns the temporary workspace and transport.
export async function runOnce({root,request,generate,preflight,heartbeat=true}) {
  await mkdir(root,{recursive:true,mode:0o700})
  const lock=join(root,'writer')
  await mkdir(lock,{mode:0o700})
  const path=key=>join(root,key+'.json')
  async function load(key) {
    try {
      const value=JSON.parse(await readFile(path(key),'utf8'))
      if(!value || !['id','lease','action'].every(k=>typeof value[k]==='string' && value[k])) throw Error('Invalid job')
      if(key==='pending' && value.kind!=='failure' && typeof value.text!=='string') throw Error('Missing reply')
      return value
    }catch(error){
      if(error.code==='ENOENT')return null
      throw Error('Unreadable job record')
    }
  }
  async function save(key,value) {
    const temp=join(root,randomUUID()+'.tmp')
    try {
      await writeFile(temp,JSON.stringify(value),{mode:0o600,flag:'wx',flush:true})
      await rename(temp,path(key))
    }finally{await rm(temp,{force:true})}
  }
  const clear=key=>rm(path(key),{force:true})
  const deliver=record=>deliverJob(record,{request,removePending:()=>clear('pending')})
  try {
    const active=await load('active'),pending=await load('pending')
    if(active && pending && ['id','lease','action'].some(k=>active[k]!==pending[k]))throw Error('Job records disagree')
    if(active || pending){
      const record=pending||{...active,kind:'failure',reason:'interrupted'}
      if(!pending)await save('pending',record)
      if(active)await clear('active')
      return await deliver(record)
    }
    if(preflight)await preflight()
    if(heartbeat)await request({action:'heartbeat',status:'ready'})
    const {job}=await request({action:'claim'})
    if(!job)return {state:'idle'}
    const {id,lease,action}=job
    if(!id || !lease || !['transcribe','feedback','chat'].includes(action))throw Error('Unsupported job')
    const marker={id,lease,action}
    await save('active',marker)
    let record
    try {
      let text
      if(action==='transcribe'){
        const folder=await mkdtemp(join(root,'audio-'))
        try {
          const response=await request({action:'audio',job:id,lease})
          if(!response.ok){await response.body?.cancel();throw Error('Recording unavailable')}
          const file=join(folder,'clip.wav')
          await saveRecordingDownload(response,file)
          text=await generate(job,file)
        } finally {await rm(folder,{recursive:true,force:true})}
      }else text=await generate(job)
      if(typeof text!=='string'||!text.trim())throw Error('Empty response')
      record={...marker,text}
    }catch{record={...marker,kind:'failure',reason:'error'}}
    await save('pending',record)
    await clear('active')
    return await deliver(record)
  } finally {await rm(lock,{recursive:true,force:true})}
}
