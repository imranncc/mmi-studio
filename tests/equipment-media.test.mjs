import test from 'node:test';
import assert from 'node:assert/strict';
import {requestEquipmentMedia} from '../lib/equipment-media.mjs';

const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const fakeStream=()=>{const tracks=[{stops:0,stop(){this.stops++;}},{stops:0,stop(){this.stops++;}}];return {getTracks:()=>tracks};};
test('equipment request preserves audio-only constraints and a valid live stream',async()=>{
 const stream=fakeStream();let requested;
 const result=await requestEquipmentMedia({getUserMedia:async c=>{requested=c;return stream;},constraints:{audio:true,video:false},signal:new AbortController().signal});
 assert.deepEqual(requested,{audio:true,video:false});assert.equal(result,stream);assert.equal(stream.getTracks()[0].stops,0);
});
test('cancelled permission requests cannot leak a stream that resolves later',async()=>{
 const pending=deferred(),controller=new AbortController(),stream=fakeStream();
 const request=requestEquipmentMedia({getUserMedia:()=>pending.promise,constraints:{audio:true},signal:controller.signal});
 await Promise.resolve();controller.abort();await assert.rejects(request,{name:'AbortError'});
 pending.resolve(stream);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(stream.getTracks().map(t=>t.stops),[1,1]);
});
test('a permission prompt that never answers times out, and releases any eventual stream',async()=>{
 const pending=deferred(),stream=fakeStream();
 const request=requestEquipmentMedia({getUserMedia:()=>pending.promise,constraints:{audio:true},signal:new AbortController().signal,timeoutMs:10});
 await assert.rejects(request,{name:'TimeoutError'});pending.resolve(stream);await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(stream.getTracks().map(t=>t.stops),[1,1]);
});
test('denials retain their useful browser error and do not wait for a timeout',async()=>{
 const error=Object.assign(new Error('Permission denied'),{name:'NotAllowedError'});
 await assert.rejects(requestEquipmentMedia({getUserMedia:async()=>{throw error;},constraints:{audio:true},signal:new AbortController().signal}),value=>value===error);
});
test('already cancelled requests never ask for device permission',async()=>{
 const controller=new AbortController();controller.abort();let requests=0;
 await assert.rejects(requestEquipmentMedia({getUserMedia:async()=>{requests++;return fakeStream();},constraints:{audio:true},signal:controller.signal}),{name:'AbortError'});assert.equal(requests,0);
});
