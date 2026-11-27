import {mkdir,readFile,writeFile,rename,rm,lstat,readdir} from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'

async function privateRoot(root){
  if(!isAbsolute(root)||root==='/'||root===process.env.HOME)throw Error('Provide a disposable workspace')
  await mkdir(root,{recursive:true,mode:0o700})
  const stat=await lstat(root)
  if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Need a private workspace')
}
async function atomic(file,data,beforeRename){
  const tmp=file+'.'+randomUUID()+'.tmp'
  try{
    await writeFile(tmp,data,{mode:0o600,flag:'wx',flush:true})
    if(beforeRename)await beforeRename()
    await rename(tmp,file)
  }finally{await rm(tmp,{force:true})}
}
async function snapshot(path){
  try{
    if(!(await lstat(path)).isFile())throw Error('Unexpected settings entry')
    return await readFile(path)
  }catch(err){if(err.code==='ENOENT')return null;throw err}
}
export async function provision(root,{port,beforeRename}={}){
  await privateRoot(root)
  const lock=join(root,'.provision')
  await mkdir(lock,{mode:0o700})
  try{
    const path=join(root,'host.json')
    for(const file of await readdir(root)){
      if(/^host\.json\.[a-f0-9-]{36}\.tmp$/.test(file))await rm(join(root,file))
    }
    const previous=await snapshot(path)
    let old
    try{old=previous?JSON.parse(previous):{session:randomBytes(32).toString('hex'),port:5173}}
    catch{throw Error('Invalid host settings')}
    const next={session:old?.session,port:port??old?.port}
    if(!/^[a-f0-9]{64}$/.test(next.session)||!Number.isInteger(next.port)||next.port<1024||next.port>65535)throw Error('Invalid host settings')
    await atomic(path,JSON.stringify(next),beforeRename)
    return {port:next.port}
  }finally{await rm(lock,{recursive:true})}
}
const escape=value=>value.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
export function preview(directory){
  if(!isAbsolute(directory))throw Error('Expected absolute demo path')
  return '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict>'+
    '<key>Label</key><string>org.example.studio.preview</string>'+
    '<key>ProgramArguments</key><array><string>'+escape(process.execPath)+'</string><string>'+
    escape(join(directory,'Host','demo.mjs'))+'</string></array></dict></plist>'
}
// Exercise replacement with an injected fixture manager only. No OS service calls.
export async function stagePreview(root,{plist,runtime},manager){
  await privateRoot(root)
  const paths=['preview.plist','runtime.mjs'].map(f=>join(root,f))
  const old=await Promise.all(paths.map(snapshot))
  try{
    await atomic(paths[1],runtime)
    await atomic(paths[0],plist)
    await manager.select(paths[0])
  }catch{
    for(const [i,file] of paths.entries()){
      if(old[i])await atomic(file,old[i])
      else await rm(file,{force:true})
    }
    await manager.select(old[0]?paths[0]:null)
    throw Error('Preview rejected. Previous files restored.')
  }
}
