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

test('non-retryable 4xx errors stop immediately and never complete',async t=>{
 for(const status of [400,401,403,409,413])await t.test(String(status),async()=>{
  const calls=[],progress=[];
  const fetcher=async(url,init)=>{
   calls.push(init.method);
   if(init.method==='POST')return response({uploadToken:'token',partSize:3});
   return response({error:`Rejected ${status}`},status);
  };
  await assert.rejects(uploadRecording(input(new Blob(['answer'])),headers,value=>progress.push(value),fetcher),{message:`Rejected ${status}`});
  assert.deepEqual(calls,['POST','PUT']);assert.deepEqual(progress,[0]);
 });
});

test('an already-saved recording returns its result without reading or uploading media',async()=>{
 let calls=0;const progress=[],saved={recordingId:'recording-id',saved:true};
 const blob={size:99,type:'audio/webm',slice(){assert.fail('saved media must not be read again');}};
 const result=await uploadRecording(input(blob),headers,value=>progress.push(value),async(url,init)=>{
  calls++;assert.equal(JSON.parse(init.body).action,'init');return response({alreadySaved:true,data:saved});
 });
 assert.deepEqual(result,saved);assert.equal(calls,1);assert.deepEqual(progress,[0,100]);
});

test('completion retries reuse receipts without uploading any part again',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const firstFailed=deferred(),secondFailed=deferred(),calls=[],completeBodies=[],progress=[];
 const fetcher=async(url,init)=>{
  calls.push(init.method);
  if(init.method==='PUT')return response({partNumber:1,etag:'stable-etag'});
  const body=JSON.parse(init.body);
  if(body.action==='init')return response({uploadToken:'token',partSize:6*MiB});
  completeBodies.push(body);
  if(completeBodies.length===1){firstFailed.resolve();throw new TypeError('Network disconnected');}
  if(completeBodies.length===2){secondFailed.resolve();return response({error:'Try again'},502);}
  return response({saved:true});
 };
 const pending=uploadRecording(input(new Blob(['one answer'])),headers,value=>progress.push(value),fetcher);
 await firstFailed.promise;await advanceRetry(t,400);
 await secondFailed.promise;await advanceRetry(t,800);
 assert.deepEqual(await pending,{saved:true});
 assert.deepEqual(calls,['POST','PUT','POST','POST','POST']);
 assert.equal(completeBodies.length,3);assert.deepEqual(completeBodies[0],completeBodies[1]);assert.deepEqual(completeBodies[1],completeBodies[2]);
 assert.deepEqual(progress,[0,99,100]);
});

test('an unconfirmed part stops after three attempts and pending status never reports completion',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const failures=[deferred(),deferred()],progress=[],postBodies=[];let attempts=0;
 const fetcher=async(url,init)=>{
  if(init.method==='POST'){
   const body=JSON.parse(init.body);postBodies.push(body);
   if(body.action==='init')return response({uploadToken:'token',partSize:6*MiB});
   assert.deepEqual(body,{action:'part-status',uploadToken:'token',partNumber:1});
   return response({pending:true});
  }
  attempts++;failures[attempts-1]?.resolve();return response({error:'Service unavailable'},503);
 };
 const pending=uploadRecording(input(new Blob(['answer'])),headers,value=>progress.push(value),fetcher);
 const rejected=assert.rejects(pending,{message:'Service unavailable'});
 await failures[0].promise;await advanceRetry(t,400);
 await failures[1].promise;await advanceRetry(t,800);
 await rejected;assert.equal(attempts,3);assert.deepEqual(progress,[0]);
 assert.deepEqual(postBodies.map(body=>body.action),['init','part-status']);
});

test('lost PUT responses recover the exact receipt and continue without re-uploading earlier parts',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const failures=[deferred(),deferred()],putCalls=[],postBodies=[],progress=[];let secondAttempts=0;
 const fetcher=async(url,init)=>{
  if(init.method==='PUT'){
   const part=Number(new URL(url,'https://example.test').searchParams.get('part'));
   putCalls.push({part,bytes:[...new Uint8Array(init.body)]});
   if(part===2){secondAttempts++;failures[secondAttempts-1]?.resolve();throw new TypeError('Response connection lost');}
   return response({partNumber:part,etag:`etag-${part}`});
  }
  const body=JSON.parse(init.body);postBodies.push(body);
  if(body.action==='init')return response({uploadToken:'token',partSize:3});
  if(body.action==='part-status'){
   assert.equal(secondAttempts,3,'status recovery happens only after the limited PUT retries');
   assert.deepEqual(body,{action:'part-status',uploadToken:'token',partNumber:2});
   assert.deepEqual(progress,[0,42],'unconfirmed media does not advance progress');
   return response({partNumber:2,etag:'confirmed-server-etag'});
  }
  assert.equal(body.action,'complete');
  assert.deepEqual(body.parts,[{partNumber:1,etag:'etag-1'},{partNumber:2,etag:'confirmed-server-etag'},{partNumber:3,etag:'etag-3'}]);
  return response({saved:true});
 };
 const pending=uploadRecording(input(new Blob([new Uint8Array([0,1,2,3,4,5,6])])),headers,value=>progress.push(value),fetcher);
 await failures[0].promise;await advanceRetry(t,400);
 await failures[1].promise;await advanceRetry(t,800);
 assert.deepEqual(await pending,{saved:true});
 assert.deepEqual(putCalls,[{part:1,bytes:[0,1,2]},{part:2,bytes:[3,4,5]},{part:2,bytes:[3,4,5]},{part:2,bytes:[3,4,5]},{part:3,bytes:[6]}]);
 assert.deepEqual(postBodies.map(body=>body.action),['init','part-status','complete']);
 assert.deepEqual(progress,[0,42,85,99,100]);
});

test('already-saved part status returns the confirmed result without further reads or completion',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const failures=[deferred(),deferred()],postBodies=[],progress=[],slices=[],saved={recordingId:'recording-id',saved:true};let attempts=0;
 const actualBlob=new Blob(['multiple parts']);
 const blob={size:actualBlob.size,type:'video/mp4',slice(start,end){slices.push([start,end]);return actualBlob.slice(start,end);}};
 const fetcher=async(url,init)=>{
  if(init.method==='PUT'){
   attempts++;failures[attempts-1]?.resolve();throw new TypeError('Response unavailable');
  }
  const body=JSON.parse(init.body);postBodies.push(body);
  if(body.action==='init')return response({uploadToken:'token',partSize:3});
  assert.deepEqual(body,{action:'part-status',uploadToken:'token',partNumber:1});
  return response({alreadySaved:true,data:saved});
 };
 const pending=uploadRecording(input(blob),headers,value=>progress.push(value),fetcher);
 await failures[0].promise;await advanceRetry(t,400);
 await failures[1].promise;await advanceRetry(t,800);
 assert.deepEqual(await pending,saved);
 assert.equal(attempts,3);assert.deepEqual(slices,[[0,3]]);
 assert.deepEqual(postBodies.map(body=>body.action),['init','part-status']);
 assert.deepEqual(progress,[0,100]);
});

test('pending status preserves a connection-loss error and previously confirmed progress',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const failures=[deferred(),deferred()],progress=[],postActions=[];let failedAttempts=0;
 const fetcher=async(url,init)=>{
  if(init.method==='PUT'){
   const part=Number(new URL(url,'https://example.test').searchParams.get('part'));
   if(part===1)return response({partNumber:1,etag:'saved-first-part'});
   failedAttempts++;failures[failedAttempts-1]?.resolve();throw new TypeError('Failed to fetch');
  }
  const body=JSON.parse(init.body);postActions.push(body.action);
  if(body.action==='init')return response({uploadToken:'token',partSize:3});
  assert.deepEqual(body,{action:'part-status',uploadToken:'token',partNumber:2});
  return response({pending:true});
 };
 const pending=uploadRecording(input(new Blob(['abcdef'])),headers,value=>progress.push(value),fetcher);
 const rejected=assert.rejects(pending,/connection dropped.*recording is kept on this device/i);
 await failures[0].promise;await advanceRetry(t,400);
 await failures[1].promise;await advanceRetry(t,800);
 await rejected;
 assert.equal(failedAttempts,3);assert.deepEqual(postActions,['init','part-status']);
 assert.deepEqual(progress,[0,50],'pending status cannot turn a partial upload into 100%');
});

test('invalid service part sizes fail before reading or sending media',async t=>{
 for(const partSize of [0,-1,0.5,6*MiB+1,'1024',null])await t.test(String(partSize),async()=>{
  let calls=0;
  const blob={size:100,type:'video/mp4',slice(){assert.fail('invalid configuration must not read media');}};
  await assert.rejects(uploadRecording(input(blob),headers,undefined,async()=>{calls++;return response({uploadToken:'token',partSize});}),/invalid part size/);
  assert.equal(calls,1);
 });
});
