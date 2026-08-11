import test from 'node:test';
import assert from 'node:assert/strict';
import {uploadRecording} from '../lib/recording-upload.mjs';

const MiB=1024*1024;
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return {promise,resolve};};
const input=blob=>({blob,recordingId:'recording-id',exerciseId:'A01',mode:'video',duration:480});
const headers={'X-Recording-Owner':'owner-id'};
async function advanceRetry(t,ms){
 // Let fetch/json rejection reach the retry timer before advancing fake time.
 for(let i=0;i<12;i++)await Promise.resolve();
 t.mock.timers.tick(ms);
}

test('uploads every byte in ordered raw parts, then completes with ordered receipts',async()=>{
 const original=new Uint8Array(12*MiB+137);
 for(let i=0;i<original.length;i++)original[i]=(i*17+Math.floor(i/MiB))%256;
 const blob=new Blob([original],{type:'video/mp4'}),calls=[],received=[],progress=[];
 const completeStarted=deferred(),finishComplete=deferred();
 const fetcher=async(url,init)=>{
  calls.push({url,init});
  assert.equal(init.headers['X-Recording-Owner'],'owner-id');
  assert.ok(init.signal instanceof AbortSignal);
  if(init.method==='PUT'){
   assert.ok(init.body instanceof ArrayBuffer,'media must be raw bytes, never Blob/FormData');
   assert.equal(init.headers['Content-Type'],'application/octet-stream');
   const part=received.length+1;
   assert.equal(url,`/api/recording-upload?uploadToken=token%2Fwith%20spaces&part=${part}`);
   received.push(new Uint8Array(init.body));
   return response({partNumber:part,etag:`etag-${part}`});
  }
  assert.equal(init.headers['Content-Type'],'application/json');
  const body=JSON.parse(init.body);
  if(body.action==='init'){
   assert.deepEqual(body,{action:'init',recordingId:'recording-id',exerciseId:'A01',mode:'video',duration:480,size:original.length,mime:'video/mp4'});
   return response({uploadToken:'token/with spaces',partSize:6*MiB});
  }
  assert.equal(body.action,'complete');
  assert.equal(received.length,3,'complete cannot be sent before every part succeeds');
  assert.deepEqual(body.parts,[1,2,3].map(partNumber=>({partNumber,etag:`etag-${partNumber}`})));
  completeStarted.resolve();
  await finishComplete.promise;
  return response({saved:true,recordingId:'recording-id'});
 };
 const pending=uploadRecording(input(blob),headers,value=>progress.push(value),fetcher);
 await completeStarted.promise;
 assert.deepEqual(received.map(bytes=>bytes.length),[6*MiB,6*MiB,137]);
 assert.deepEqual(Buffer.concat(received),Buffer.from(original),'no byte can be lost, repeated, or reordered at part boundaries');
 assert.deepEqual(progress,[0,49,99,99]);
 assert.ok(progress.every(value=>value<=99),'100% requires a confirmed completed upload');
 assert.deepEqual(calls.map(call=>call.init.method),['POST','PUT','PUT','PUT','POST']);
 finishComplete.resolve();
 assert.deepEqual(await pending,{saved:true,recordingId:'recording-id'});
 assert.deepEqual(progress,[0,49,99,99,100]);
});

test('a failed part retries the same bytes without restarting successful parts',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const failed=deferred(),putCalls=[],progress=[];let secondAttempts=0,initCount=0,completeCount=0;
 const fetcher=async(url,init)=>{
  if(init.method==='PUT'){
   const part=Number(new URL(url,'https://example.test').searchParams.get('part'));
   putCalls.push({part,bytes:[...new Uint8Array(init.body)]});
   if(part===2&&secondAttempts++===0){failed.resolve();return response({error:'Temporary outage'},503);}
   return response({partNumber:part,etag:`part-${part}`});
  }
  const body=JSON.parse(init.body);
  if(body.action==='init'){initCount++;return response({uploadToken:'token',partSize:3});}
  completeCount++;assert.deepEqual(body.parts.map(part=>part.partNumber),[1,2,3]);return response({saved:true});
 };
 const pending=uploadRecording(input(new Blob([new Uint8Array([0,1,2,3,4,5,6])])),headers,value=>progress.push(value),fetcher);
 await failed.promise;await advanceRetry(t,400);
 assert.deepEqual(await pending,{saved:true});
 assert.deepEqual(putCalls,[{part:1,bytes:[0,1,2]},{part:2,bytes:[3,4,5]},{part:2,bytes:[3,4,5]},{part:3,bytes:[6]}]);
 assert.equal(initCount,1);assert.equal(completeCount,1);
 assert.deepEqual(progress,[0,42,85,99,100],'retry does not reset or double-count progress');
});