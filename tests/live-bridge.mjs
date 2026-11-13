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