import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtemp,readFile,readdir,rm,stat} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {provision,preview,stagePreview} from './settings.mjs'

async function workspace(t){
  const root=await mkdtemp(join(tmpdir(),'studio & fixtures '))
  t.after(()=>rm(root,{recursive:true,force:true}))
  return root
}
test('settings stay private, stable and intact across interrupted writes',async t=>{
  const root=await workspace(t)
  const file=join(root,'host.json')
  assert.deepEqual(await provision(root),{port:5173})
  const original=await readFile(file,'utf8')
  assert.equal((await stat(file)).mode&0o777,0o600)
  await provision(root)
  assert.equal(await readFile(file,'utf8'),original)
  await assert.rejects(provision(root,{port:8020,beforeRename:()=>{throw Error('interrupted')}}))
  assert.equal(await readFile(file,'utf8'),original)
  assert.deepEqual(await readdir(root),['host.json'])
  await provision(root,{port:8021})
  assert.equal(JSON.parse(await readFile(file)).session,JSON.parse(original).session)
})
test('preview parses paths and restores the previous pair when registration fails',async t=>{
  const root=await workspace(t)
  const plist=preview(root)
  const tree=JSON.parse(execFileSync('python3',['-c','import plistlib,json,sys;print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))'],{input:plist}))
  assert.deepEqual(tree.ProgramArguments,[process.execPath,join(root,'Host','demo.mjs')])
  const selected=[]
  const manager={select:async file=>{
    selected.push(await readFile(file,'utf8'))
    if(selected.length===2)throw Error('fixture rejection')
  }}
  await stagePreview(root,{plist,runtime:'original'},manager)
  await assert.rejects(stagePreview(root,{plist:preview(root+'/next'),runtime:'new'},manager),/restored/)
  assert.equal(selected[2],plist)
  assert.equal(await readFile(join(root,'runtime.mjs'),'utf8'),'original')
})
