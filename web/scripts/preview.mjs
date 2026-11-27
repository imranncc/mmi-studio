import {Miniflare} from 'miniflare';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash,randomBytes} from 'node:crypto';
import {spawn} from 'node:child_process';

const tests=process.argv.slice(2);
const port=tests.length?5173:Number(process.env.MMI_PORT||5173);
if(!Number.isInteger(port)||port<1024||port>65535)throw Error('Invalid preview port');
const dir=mkdtempSync(join(tmpdir(),'mmi-local-'));
const secret=randomBytes(32).toString('hex');
const mf=new Miniflare({
 host:'127.0.0.1',port,modulesRoot:resolve('dist/server'),
 modules:['index.js',...readdirSync('dist/server',{recursive:true}).filter(x=>x.endsWith('.js')&&x!=='index.js')].map(x=>({type:'ESModule',path:resolve('dist/server',x)})),
 compatibilityDate:'2026-05-15',compatibilityFlags:['nodejs_compat'],
 d1Databases:['DB'],d1Persist:dir,r2Buckets:['BUCKET'],
 assets:{directory:resolve('dist/client'),binding:'ASSETS',routerConfig:{has_user_worker:true}},
 bindings:tests.length?{MMI_HOST_SECRET_SHA256:createHash('sha256').update(secret).digest('hex')}:{},
});
let done;
const stop=new Promise(r=>{done=r});
process.once('SIGINT',done);process.once('SIGTERM',done);
try{
 const url=await mf.ready;
  // The local worker can take a moment to begin accepting connections after
  // mf.ready resolves; poll until it does so spawned suites never see a bare
  // ECONNRESET on their first request.
  {
    let lastErr;
    for(let attempt=0;attempt<50;attempt++){
      try{
        const probe=await fetch(new URL('/api/studio',url),{method:'GET'});
        await probe.arrayBuffer();
        break;
      }catch(e){
        lastErr=e;
        await new Promise(r=>setTimeout(r,100));
      }
    }
    if(lastErr)throw lastErr;
  }
 const db=await mf.getD1Database('DB');
 for(const f of readdirSync('drizzle').filter(x=>x.endsWith('.sql')).sort()){
  const sql=readFileSync(join('drizzle',f),'utf8').replaceAll('--> statement-breakpoint','');
  await db.batch(sql.split(';').map(t=>t.trim()).filter(Boolean).map(t=>db.prepare(t)));
 }
 if(!tests.length){
  console.log('Fictional demo at',url.href,'· storage is discarded on exit');
  await stop;
 }else{
  const dbs=readdirSync(dir,{recursive:true}).filter(p=>p.endsWith('.sqlite')&&!p.endsWith('metadata.sqlite'));
  if(dbs.length!==1)throw Error('Expected one isolated database');
  const env={...process.env,MMI_TEST_DATABASE:join(dir,dbs[0]),MMI_DISPOSABLE_DEMO:'1',MMI_MOCK_SECRET:secret};
  for(const name of tests){
   if(!/^[\w-]+$/.test(name))throw Error('Invalid test selection');
   await db.batch(['coach_jobs','messages','attempts','sessions','bridge_hosts'].map(t=>db.prepare('DELETE FROM '+t)));
   if(!['api-smoke','journey','browser'].includes(name)){
    const r=await fetch(new URL('/api/studio',url),{method:'POST',headers:{Origin:url.origin,Cookie:'mmi_demo=1','Content-Type':'application/json'},body:JSON.stringify({action:'consent',value:true})});
    if(!r.ok)throw Error('Could not initialize the fictional learner '+r.status);
    await r.arrayBuffer();
   }
   const selected=['conversation-backend','privacy','live-bridge','browser'].includes(name)?['api-smoke',name]:name==='journey'?['api-smoke','full-journey']:[name];
   for(const suite of selected){
    console.log('Running',suite);
    const r=spawn(suite==='browser'?'python3':process.execPath,['tests/'+suite+(suite==='browser'?'.py':'.mjs')],{env,stdio:'inherit',timeout:120000});
    if(await new Promise((resolve,reject)=>{r.on('error',reject);r.on('close',resolve)})!==0){console.error('Failed suite '+suite);process.exitCode=1;break;}
   }
  }
 }
}finally{await mf.dispose();rmSync(dir,{recursive:true,force:true});}
