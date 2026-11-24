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