import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,stat,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {saveRecordingDownload,maxTranscriptionRecordingBytes} from './recording-download.mjs';

async function fixture(run){const directory=await mkdtemp(join(tmpdir(),'mmi-download-qa-'));try{await run(join(directory,'recording'));}finally{await rm(directory,{recursive:true,force:true});}}
function stream(size,chunkSize=1024*1024){let left=size;return new ReadableStream({pull(controller){if(!left){controller.close();return;}const amount=Math.min(left,chunkSize);controller.enqueue(new Uint8Array(amount).fill(7));left-=amount;}});}
test('the transcription host accepts the full 64 MiB app limit with bounded streaming',async()=>{
 assert.equal(maxTranscriptionRecordingBytes,64*1024*1024);
 await fixture(async file=>{const size=maxTranscriptionRecordingBytes;assert.equal(await saveRecordingDownload(new Response(stream(size),{headers:{'content-length':String(size)}}),file),size);const saved=await stat(file);assert.equal(saved.size,size);assert.equal(saved.mode&0o777,0o600);});
});
test('an oversized declared download is rejected without creating a local recording',async()=>{
 await fixture(async file=>{await assert.rejects(saveRecordingDownload(new Response(stream(1),{headers:{'content-length':String(maxTranscriptionRecordingBytes+1)}}),file),/64 MiB/);await assert.rejects(stat(file),{code:'ENOENT'});});
});
test('stream enforcement catches undeclared excess and removes partial recording bytes',async()=>{
 await fixture(async file=>{await assert.rejects(saveRecordingDownload(new Response(stream(1025,128)),file,{limit:1024}),/64 MiB/);await assert.rejects(stat(file),{code:'ENOENT'});});
});
test('a truncated or interrupted download cannot be sent to transcription',async()=>{
 await fixture(async file=>{await assert.rejects(saveRecordingDownload(new Response(stream(512),{headers:{'content-length':'1024'}}),file),/incomplete/);await assert.rejects(stat(file),{code:'ENOENT'});});
 await fixture(async file=>{const body=new ReadableStream({start(c){c.enqueue(new Uint8Array(128));c.error(new Error('connection interrupted'));}});await assert.rejects(saveRecordingDownload(new Response(body),file),/connection interrupted/);await assert.rejects(stat(file),{code:'ENOENT'});});
});
test('small audio downloads preserve every byte without requiring a length header',async()=>{
 await fixture(async file=>{assert.equal(await saveRecordingDownload(new Response(stream(257,71)),file),257);assert.deepEqual(new Uint8Array(await readFile(file)),new Uint8Array(257).fill(7));});
});
test('opening a duplicate destination preserves the existing bytes',async()=>{
 await fixture(async file=>{
  await saveRecordingDownload(new Response(new Uint8Array([5,8])),file)
  await assert.rejects(saveRecordingDownload(new Response(new Uint8Array([1,2])),file),{code:'EEXIST'})
  assert.deepEqual([...await readFile(file)],[5,8])
 })
})
test('short writes drain the chunk and stalled writes abort it',async()=>{
 const bytes=Buffer.from('a complete sample')
 const saved=[]
 const openFile=async()=>({
   async write(data,offset,length){
     const n=Math.min(length,3)
     saved.push(...data.subarray(offset,offset+n))
     return {bytesWritten:n}
   },
   async close(){}
 })
 await fixture(async file=>{
   await saveRecordingDownload(new Response(bytes),file,{openFile})
   assert.deepEqual(Buffer.from(saved),bytes)
   await assert.rejects(saveRecordingDownload(new Response(bytes),file,{openFile:async()=>({
     async write(){return {bytesWritten:0}}, async close(){}
   })}),/could not be saved/)
 })
})
