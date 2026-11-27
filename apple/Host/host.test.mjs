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
 assert.equal((await run(accept)).state,'completed')
 assert.equal(results.size,1);assert.equal(generated.length,1)
 assert.deepEqual(calls.map(c=>c.action),['heartbeat','claim','audio','complete','complete'])
 assert.deepEqual(calls[3],calls[4]);assert.deepEqual(await readdir(root),[])
})
test('a revoked lease closes without another generation',async t=>{
 const {root,run,calls,generated}=await setup(t)
 const outcome=await run(m=>{if(m.action==='complete')throw Object.assign(Error(),{status:409})})
 assert.equal(outcome.state,'rejected');assert.equal(calls.at(-1).action,'fail')
 assert.equal(generated.length,1);assert.deepEqual(await readdir(root),[])
})
test('recover an interrupted operation without claiming another',async t=>{
 const {root,run,calls,job}=await setup(t)
 await writeFile(join(root,'active.json'),JSON.stringify(job))
 await run()
 assert.deepEqual(calls.map(x=>x.action),['fail']);assert.equal(calls[0].reason,'interrupted')
})
test('mismatched and corrupt records stop new work',async t=>{
 const {root,run,job,calls}=await setup(t)
 await writeFile(join(root,'active.json'),JSON.stringify(job))
 const pending=join(root,'pending.json')
 await writeFile(pending,JSON.stringify({...job,lease:'another',text:'demo'}))
 await assert.rejects(run(),/disagree/)
 await writeFile(pending,'bad')
 await assert.rejects(run(),/Unreadable/)
 assert.equal(await readFile(pending,'utf8'),'bad');assert.equal(calls.length,0)
})
test('a second writer cannot enter an occupied workspace',async t=>{
 const {root,run,calls}=await setup(t)
 await mkdir(join(root,'writer'))
 await assert.rejects(run(),{code:'EEXIST'})
 assert.equal(calls.length,0)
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
test('only the current lease can publish one result to its owner',async t=>{
 const {root}=await setup(t)
 let version=1,consent=true,accepted=0,lost=true
 const visible=new Map()
 const request=async m=>{
   if(m.action==='claim')return {job:{action:'transcribe',id:'task',lease:String(version)}}
   if(m.action==='audio')return new Response('clip')
   if(m.action==='complete'){
     if(!consent||m.lease!==String(version))throw Object.assign(Error(),{status:409})
     if(!visible.has('owner')){accepted++;visible.set('owner',m.text)}
     if(lost){lost=false;throw Error('lost acknowledgement')}
   }
 }
 const run=generate=>runOnce({root,request,generate})
 assert.equal((await run(async()=>{consent=false;version++;return 'stale'})).state,'rejected')
 consent=true
 assert.equal(visible.size,0)
 assert.equal((await run(async()=> 'current')).state,'retrying')
 assert.equal((await run(async()=> assert.fail('second generation'))).state,'completed')
 assert.equal(accepted,1)
 assert.equal(visible.get('owner'),'current')
 assert.equal(visible.has('another'),false)
})
test('only one owner claims work until the first releases the workspace',async t=>{
 const {root}=await setup(t)
 const hold=Promise.withResolvers(), entered=Promise.withResolvers()
 const request=async m=>{
   if(m.action==='claim'){entered.resolve();await hold.promise;return {}}
 }
 const first=runOnce({root,request})
 await entered.promise
 await assert.rejects(runOnce({root,request}),{code:'EEXIST'})
 hold.resolve()
 await first
 assert.equal((await runOnce({root,request})).state,'idle')
})
test('a failed offline prerequisite prevents the host from claiming audio',async t=>{
 const {root,calls}=await setup(t)
 await assert.rejects(runOnce({root,request:async m=>calls.push(m),preflight:async()=>{
   throw Error('Missing local model file')
 }}),/Missing local model/)
 assert.deepEqual(calls,[])
 assert.deepEqual(await readdir(root),[])
})
