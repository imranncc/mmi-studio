if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Run with the QA host stopped, against the local emulator only.
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173',config={origin:'http://127.0.0.1:5173',secret:process.env.MMI_MOCK_SECRET};
assert.ok(config.secret,'Set a disposable MMI_MOCK_SECRET for the local emulator');
async function call(body,path='/api/coach',expected=200,headers={Cookie:'mmi_demo=1',Origin:origin}){const r=await fetch(origin+path,{method:body?'POST':'GET',headers:{...headers,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const raw=await r.text();let d;try{d=JSON.parse(raw);}catch{d={error:raw};}assert.equal(r.status,expected,`${path} ${body?.action}: ${d.error||''}`);return d;}
const worker=(body,status=200,extra={})=>call(body,'/api/tutor-host',status,{'X-MMI-Host':config.secret,...extra});
const chat=(message='LOCAL QA transport only')=>({action:'chat',message,requestId:crypto.randomUUID()});
await call({action:'consent',value:true},'/api/studio');
await worker({action:'heartbeat',status:'ready'});
const message='How can a fictional library helper listen better?';
const q=await call(chat(message));
const {job}=await worker({action:'claim'});
assert.equal(job.id,q.job);
assert.ok(JSON.stringify(job).includes(message));
const text='Ask a clarifying question before offering a suggestion.';
const reply={action:'complete',job:q.job,lease:job.lease,text};
await worker(reply);
await worker(reply);
const messages=await call(null,'/api/studio?action=messages');
assert.equal(messages.filter(m=>JSON.stringify(m).includes(text)).length,1);
await call({action:'consent',value:false},'/api/studio');
await call(chat(),'/api/coach',403);
console.log('PASS simulated tutor conversation, replay and consent withdrawal');

// Cross the real demo HTTP boundary with an isolated host and no external provider.
const {localTransport}=await import('../../apple/Host/transport.mjs');
const {runOnce}=await import('../../apple/Host/host.mjs');
const {mkdtemp,rm}=await import('node:fs/promises');
const {tmpdir}=await import('node:os');
const {join}=await import('node:path');
const root=await mkdtemp(join(tmpdir(),'mmi-integration-'));
const send=localTransport({port:5173,session:config.secret});
const consent=value=>call({action:'consent',value},'/api/studio');
const owned=()=>call(null,'/api/studio?action=messages');
try{
 await consent(true);
 await send({action:'heartbeat',status:'ready'});
 await call(chat('Ask about return deadlines'));
 const stale='Stale reply from the old lease';
 const rejected=await runOnce({root,request:send,generate:async()=>{
   await consent(false);
   await consent(true);
   return stale;
 }});
 assert.equal(rejected.state,'rejected');
 assert.ok(!JSON.stringify(await owned()).includes(stale));
 await call(chat('Ask about alternative copies'));
 let lost=true,generated=0;
 const host=()=>runOnce({root,request:async m=>{
   const result=await send(m);
   if(m.action==='complete'&&lost){lost=false;throw Error('Dropped acknowledgement')}
   return result;
 },generate:async()=>{generated++;return 'Try the next available edition.'}});
 assert.equal((await host()).state,'retrying');
 assert.equal((await host()).state,'completed');
 assert.equal(generated,1);
 const visible=m=>JSON.stringify(m).includes('Try the next available edition.');
 assert.equal((await owned()).filter(visible).length,1);
 const other=await call(null,'/api/studio?action=messages',200,{Cookie:'mmi_demo=2',Origin:origin});
 assert.equal(other.filter(visible).length,0);
 console.log('PASS Apple host rejected revoked work and delivered one private reply after a lost acknowledgement');
}finally{await rm(root,{recursive:true,force:true})}
