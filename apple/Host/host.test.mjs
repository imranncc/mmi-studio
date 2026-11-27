import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,writeFile,readFile,readdir,rm,mkdir} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {runOnce} from './host.mjs'

async function setup(t){
 const root=await mkdtemp(join(tmpdir(),'studio-host-'))
 t.after(()=>rm(root,{recursive:true,force:true}))
 const job={id:'demo',lease:'fixture',action:'transcribe'}
 const calls=[],generated=[]
 const run=fn=>runOnce({root,request:async msg=>{
   calls.push(msg)
   if(msg.action==='claim')return {job}
   if(msg.action==='audio'){
     assert.equal(msg.lease,job.lease)
     return new Response(new Uint8Array([1,2,3]))
   }
   if(fn)return fn(msg)
 },generate:async (_,file)=>{
   assert.deepEqual([...await readFile(file)],[1,2,3]);generated.push(file);return 'fictional text'
 }})
 return {root,run,job,calls,generated}
}
test('a dropped acknowledgement preserves the result through restart',async t=>{
 const {root,run,calls,generated}=await setup(t)
 const results=new Map()
 let drop=true
 const accept=msg=>{
  if(msg.action==='complete'){
   results.set(msg.job,msg.text)
   if(drop){drop=false;throw Error('lost acknowledgement')}
  }
 }
 assert.equal((await run(accept)).state,'retrying')
 assert.deepEqual(await readdir(root),['pending.json'])
})
test('old audio folders survive new attempts',async t=>{
 const {root,run,generated}=await setup(t)
 await mkdir(join(root,'audio-old'))
 await run();await run()
 assert.notEqual(generated[0],generated[1]);assert.deepEqual(await readdir(root),['audio-old'])
})
test('reject stale audio before speech and clean up after worker failures',async t=>{
 const {root}=await setup(t)
 let calls=0
 for(const status of [409,200]){
   const outcome=await runOnce({root,request:async m=>{
     if(m.action==='claim')return {job:{id:'a',action:'transcribe',lease:'old'}}
     if(m.action==='audio')return new Response('clip',{status})
   },generate:async()=>{calls++;throw Error('synthetic failure')}})
   assert.equal(outcome.state,'failed')
   assert.deepEqual(await readdir(root),[])
 }
 assert.equal(calls,1)
})
test('a failed offline prerequisite prevents the host from claiming audio',async t=>{
 const {root,calls}=await setup(t)
 await assert.rejects(runOnce({root,request:async m=>calls.push(m),preflight:async()=>{
   throw Error('Missing local model file')
 }}),/Missing local model/)
 assert.deepEqual(calls,[])
 assert.deepEqual(await readdir(root),[])
})
