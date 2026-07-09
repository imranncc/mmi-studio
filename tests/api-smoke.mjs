if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Run only against the fresh LOCAL mock user. Never point this at the published site.
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173';
const owner=crypto.randomUUID();
const cookie='mmi_demo=1';
const call=async(body,path='/api/studio',status=200)=>{const r=await fetch(origin+path,{headers:{Cookie:cookie,Origin:origin,'X-MMI-Recorder':owner,...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});assert.equal(r.status,status,`${path} ${body?.action}`);return r.json();};
let b=await call();assert.equal(b.next.kind,'welcome','Use a clean local mock session for this check');assert.equal(b.profiles.length,0);assert.equal(typeof b.aiReady,'boolean');await call(null,'/api/studio?action=document&id=DEMO-01',423);await call({action:'begin-case',id:'E01'},'/api/studio',423);
const unauthorized=await fetch(origin+'/api/studio');assert.equal(unauthorized.status,401);
const csrf=await fetch(origin+'/api/studio',{method:'POST',headers:{Cookie:cookie,Origin:'https://foreign.invalid','Content-Type':'application/json'},body:JSON.stringify({action:'start'})});assert.equal(csrf.status,403);
b=await call({action:'start'});assert.equal(b.next.id,'B01');