if(process.env.MMI_DISPOSABLE_DEMO!=='1')throw Error('Use only an isolated demo emulator');
// Run only against the fresh LOCAL mock user. Never point this at the published site.
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:5173';
const owner=crypto.randomUUID();
const cookie='mmi_demo=1';
const call=async(body,path='/api/studio',status=200)=>{const r=await fetch(origin+path,{headers:{Cookie:cookie,Origin:origin,'X-MMI-Recorder':owner,...(body?{'Content-Type':'application/json'}:{})},method:body?'POST':'GET',body:body?JSON.stringify(body):undefined});assert.equal(r.status,status,`${path} ${body?.action}`);return r.json();};