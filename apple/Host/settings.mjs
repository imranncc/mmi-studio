import {mkdir,readFile,writeFile,rename,rm,lstat,readdir} from 'node:fs/promises'
import {join,isAbsolute} from 'node:path'
import {randomBytes,randomUUID} from 'node:crypto'

async function privateRoot(root){
  if(!isAbsolute(root)||root==='/'||root===process.env.HOME)throw Error('Provide a disposable workspace')
  await mkdir(root,{recursive:true,mode:0o700})
  const stat=await lstat(root)
  if(!stat.isDirectory()||stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Need a private workspace')
}
