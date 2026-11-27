// Run a complete synthetic job without sockets, user data or a model.
import {EventEmitter} from 'node:events'
import {mkdtemp,readFile,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {runOnce} from './host.mjs'
import {answer} from './tutor.mjs'
import {runTranscription} from './transcription.mjs'
import assert from 'node:assert/strict'

const root=await mkdtemp(join(tmpdir(),'studio-demo-'))
const result=new Map()
let first=true, generations=0
const clip=Buffer.alloc(1644)
clip.write('RIFF');clip.writeUInt32LE(1636,4);clip.write('WAVEfmt ',8)
clip.writeUInt32LE(16,16);clip.writeUInt16LE(1,20);clip.writeUInt16LE(1,22)
clip.writeUInt32LE(8000,24);clip.writeUInt32LE(16000,28);clip.writeUInt16LE(2,32)
clip.writeUInt16LE(16,34);clip.write('data',36);clip.writeUInt32LE(1600,40)
const request=async m=>{
  if(m.action==='claim')return {job:{id:'example',lease:'local',action:'transcribe'}}
  if(m.action==='audio')return new Response(clip)
  if(m.action==='complete'){
    result.set(m.job,m.text)
    if(first){first=false;throw Error('Lost response')}
  }
}
const generate=async (_,file)=>{
  generations++
  assert.deepEqual(await readFile(file),clip)
  const child=Object.assign(new EventEmitter(),{stdout:new EventEmitter(),stderr:{resume(){}},kill(){}})
  const pending=runTranscription('fixture',[],{spawnProcess:()=>child})
  child.stdout.emit('data',Buffer.from(JSON.stringify({text:'I would check both reservations.'})))
  child.emit('close',0)
  return pending
}
try{
  assert.equal((await runOnce({root,request,generate})).state,'retrying')
  assert.equal((await runOnce({root,request,generate})).state,'completed')
  assert.equal(generations,1)
  assert.equal(result.size,1)
  const events=new EventEmitter()
  const feedback=await answer({events,threadId:'fixture',start:()=>{
    events.emit('notification',{method:'item/completed',params:{threadId:'fixture',turnId:'current',item:{
      type:'agentMessage',id:'one',text:'Ask each reader what they need before choosing a response.',phase:'final_answer'
    }}})
    events.emit('notification',{method:'turn/completed',params:{threadId:'fixture',turn:{id:'current',status:'completed'}}})
    return {turn:{id:'current'}}
  }})
  console.log('Synthetic transcript:',result.get('example'))
  console.log('Scripted feedback:',feedback)
  console.log('One generation and one result after a lost acknowledgement.')
}finally{await rm(root,{recursive:true,force:true})}
