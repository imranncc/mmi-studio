import test from 'node:test';
import assert from 'node:assert/strict';
import {createNativeMetadataMerge} from '../lib/native-metadata.mjs';

const response=()=>({state:{completed:['L05']},revision:18,aiReady:true,host:{status:'ready'},attempts:[{id:'saved-answer'}]});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('a hung native bridge cannot delay accepting saved progress or change server readiness',async()=>{
 const merge=createNativeMetadataMerge(()=>new Promise(()=>{}),{timeoutMs:5});
 const server=response(),result=merge(server,true);
 assert.equal(typeof result.then,'undefined','metadata merge must return synchronously');
 assert.equal(result.state,server.state);
 assert.equal(result.attempts,server.attempts);
 assert.equal(result.revision,18);
 assert.equal(result.aiReady,true);
 assert.equal(result.nativeConnection.platform,'native','native settings remain available');
 assert.equal(server.nativeConnection,undefined,'the server response is not mutated');
 await new Promise(resolve=>setTimeout(resolve,10));
});

test('rejected native metadata is contained; successful server responses still return',async()=>{
 let calls=0;
 const merge=createNativeMetadataMerge(()=>{calls++;throw new Error('Native bridge unavailable');});
 const server=response();
 assert.equal(merge(server,true).revision,18);
 await settle();
 assert.equal(merge({...server,revision:19},true).revision,19);
 await settle();
 assert.equal(calls,1,'unavailable metadata is rate-limited across progress polling');
});

test('valid native details are cached without overriding backend fields',async()=>{
 let calls=0;
 const merge=createNativeMetadataMerge(async()=>{calls++;return {platform:'macOS',mode:'demo-host',aiReady:false};});
 const server=response();
 assert.equal(merge(server,true).nativeConnection.platform,'native');
 await settle();
 const result=merge(server,true);
 assert.equal(result.nativeConnection.platform,'macOS');
 assert.equal(result.aiReady,true);
 assert.equal(calls,1);
});

test('timed-out late replies cannot replace newer native metadata',async()=>{
 let calls=0,resolveFirst;
 const first=new Promise(resolve=>{resolveFirst=resolve;});
 const merge=createNativeMetadataMerge(()=>++calls===1?first:Promise.resolve({platform:'iOS'}),{timeoutMs:5,refreshMs:0});
 const server=response();
 merge(server,true);
 await new Promise(resolve=>setTimeout(resolve,10));
 merge(server,true);
 await settle();
 resolveFirst({platform:'stale macOS'});
 await settle();
 assert.equal(merge(server,true).nativeConnection.platform,'iOS');
 await settle();
});

test('web mode and conversation data do not request native metadata',async()=>{
 let calls=0;
 const merge=createNativeMetadataMerge(()=>{calls++;return {};});
 const server=response(),conversation={messages:[],attempts:[]};
 assert.equal(merge(server,false),server);
 assert.equal(merge(conversation,true),conversation);
 await settle();
 assert.equal(calls,0);
});
