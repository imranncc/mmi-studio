import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {runTranscription} from './transcription.mjs';
function child(){const c=new EventEmitter();c.stdout=new EventEmitter();c.stderr={resume(){}};c.signals=[];c.kill=s=>c.signals.push(s);return c;}
test('transcription waits for drained stdout, including data after exit',async()=>{
 const c=child(),result=runTranscription('python',[],{spawnProcess:()=>c});
 c.stdout.emit('data','{"text":"hello');c.emit('exit',0);c.stdout.emit('data',' learner"}');c.emit('close',0);
 assert.equal(await result,'hello learner');assert.deepEqual(c.signals,[]);
});
test('transcription timeout settles even if child never emits exit',async()=>{
 const c=child();await assert.rejects(runTranscription('python',[],{spawnProcess:()=>c,timeout:10}),/did not finish in time/);
 assert.deepEqual(c.signals,['SIGKILL']);
});
test('excessive transcription output immediately stops the child and request',async()=>{
 const c=child(),result=runTranscription('python',[],{spawnProcess:()=>c,maxOutput:10});
 c.stdout.emit('data','x'.repeat(11));await assert.rejects(result,/too much output/);assert.deepEqual(c.signals,['SIGKILL']);
});
test('invalid and empty transcription output fails without hanging',async()=>{
 for(const out of ['not json','{"text":"  "}','{"text":42}']){
  const c=child(),result=runTranscription('python',[],{spawnProcess:()=>c});c.stdout.emit('data',out);c.emit('close',0);
  await assert.rejects(result,/did not complete/);
 }
});
test('transcription process startup failure settles and clears deadline',async()=>{
 const c=child(),result=runTranscription('python',[],{spawnProcess:()=>c});c.emit('error',new Error('ENOENT'));
 await assert.rejects(result,/could not start/);
});
test('every UTF-8 split preserves the same transcript',async()=>{
 const text='café 東京', bytes=Buffer.from(JSON.stringify({text}))
 for(let i=1;i<bytes.length;i++){
  const c=child(),result=runTranscription('fixture',[],{spawnProcess:()=>c})
  c.stdout.emit('data',bytes.subarray(0,i));c.stdout.emit('data',bytes.subarray(i));c.emit('close',0)
  assert.equal(await result,text)
 }
})
test('enforce the byte ceiling before decoding and reject broken UTF-8',async()=>{
 const bytes=Buffer.from(JSON.stringify({text:'東京'}))
 for(const b of [bytes,Buffer.from([0xff])]){
  const c=child(),result=runTranscription('fixture',[],{spawnProcess:()=>c,maxOutput:bytes.length-1})
  c.stdout.emit('data',b);c.emit('close',0)
  await assert.rejects(result)
 }
})
