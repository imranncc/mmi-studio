import {createServer} from 'node:http'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import test from 'node:test'
import assert from 'node:assert/strict'
import {localTransport} from './transport.mjs'

async function fixture(t,handler){
 const session=randomBytes(32).toString('hex')
 const server=createServer((req,res)=>{
  if(req.headers['x-mmi-host']!==session){res.writeHead(401).end();return}
  handler(req,res)
 })
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 t.after(()=>{server.closeAllConnections();server.close()})
 return {port:server.address().port,session}
}
test('the worker receives the requested job and lease on loopback',async t=>{
 const options=await fixture(t,(req,res)=>{
  if(req.method==='GET' && req.url==='/api/tutor-host?job=a%26b' && req.headers['x-mmi-lease']==='fixture'){
   res.end('sample');return
  }
  res.writeHead(409).end()
 })
 const send=localTransport(options)
 const reply=await send({action:'audio',job:'a&b',lease:'fixture'})
 assert.equal(await reply.text(),'sample')
 await assert.rejects(send({action:'audio',job:'a&b',lease:'old'}),{status:409})
})
test('redirects do not forward the host session',async t=>{
 let forwarded=0
 const options=await fixture(t,(req,res)=>{
  if(req.url==='/other')forwarded++
  res.writeHead(307,{Location:'/other'}).end()
 })
 await assert.rejects(localTransport(options)({action:'claim'}),/unavailable/)
 assert.equal(forwarded,0)
})
test('a stalled response body cannot keep a claim open',async t=>{
 const options=await fixture(t,(req,res)=>{res.writeHead(200);res.write('{')})
 await assert.rejects(localTransport({...options,timeout:80})({action:'claim'}),/unavailable/)
})
