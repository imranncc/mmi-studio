import test from 'node:test';
import assert from 'node:assert/strict';
import {createSpeechReader,speechChunks} from '../lib/speech-reader.mjs';

function harness(t,{voices=[],getVoices=true,speakError=null,startTimeoutMs=100}={}){
 const states=[],errors=[],spoken=[],calls=[];
 class Utterance{constructor(text){this.text=text;}}
 const synthesis={
  paused:false,
  speak(utterance){calls.push('speak');if(speakError)throw speakError;spoken.push(utterance);},
  cancel(){calls.push('cancel');},
  pause(){calls.push('pause');this.paused=true;},
  resume(){calls.push('resume');this.paused=false;},
  ...(getVoices?{getVoices:()=>voices}:{})
 };
 const reader=createSpeechReader({synthesis,Utterance,onState:value=>states.push(value),onError:value=>errors.push(value),startTimeoutMs});
 t.after(()=>reader.dispose());
 return {reader,synthesis,spoken,states,errors,calls,last:()=>states.at(-1)};
}

test('long scenario and every numbered task survive chunking and complete playback',t=>{
 const text='Scenario\n\n'+Array.from({length:35},(_,i)=>`A colleague describes detail ${i+1}, and asks you to consider their point of view.`).join('\n')+'\n\nTask\n1. Explain the concern.\n2. Explain your next action.\n3. State how you would follow up.';
 const normalized=text.replace(/\s+/g,' ').trim(),chunks=speechChunks(text);
 assert.ok(chunks.length>10);assert.ok(chunks.every(chunk=>chunk.length>0&&chunk.length<=220));
 assert.equal(chunks.join(' '),normalized);
 const h=harness(t);h.reader.play(text);
 for(let i=0;i<chunks.length;i++){
  assert.equal(h.spoken.length,i+1,'only the current chunk should be queued');
  assert.equal(h.spoken[i].text,chunks[i]);
  h.spoken[i].onstart();h.spoken[i].onend();
 }
 assert.equal(h.spoken.map(u=>u.text).join(' '),normalized);
 assert.equal(h.last(),'ended');assert.deepEqual(h.errors,['']);
});

test('chunking preserves a long unbroken token without dropping characters',()=>{
 const token='x'.repeat(800);const chunks=speechChunks(token);
 assert.ok(chunks.every(chunk=>chunk.length<=220));assert.equal(chunks.join(''),token);
});

test('pause, stop, and play again resumes the global paused synthesis queue',t=>{
 const h=harness(t);h.reader.play('First question.');h.spoken[0].onstart();
 h.reader.pause();assert.equal(h.last(),'paused');assert.equal(h.synthesis.paused,true);
 h.reader.stop();assert.equal(h.last(),'idle');
 h.reader.play('Second question.');assert.equal(h.synthesis.paused,false);
 assert.deepEqual(h.calls.slice(-3),['cancel','resume','speak']);
 h.spoken[1].onstart();assert.equal(h.last(),'playing');
});

test('pause and resume continue the current chunk without duplicating it',t=>{
 const h=harness(t);h.reader.play('A single question.');const utterance=h.spoken[0];utterance.onstart();
 h.reader.pause();h.reader.resume();assert.equal(h.spoken.length,1);assert.equal(h.last(),'playing');
 utterance.onend();assert.equal(h.last(),'ended');
});

test('a chunk ending while paused advances only after resume',t=>{
 const text='One detailed point. '.repeat(30),chunks=speechChunks(text),h=harness(t);
 assert.ok(chunks.length>1);h.reader.play(text);h.spoken[0].onstart();h.reader.pause();h.spoken[0].onend();
 assert.equal(h.spoken.length,1);assert.equal(h.last(),'paused');
 h.reader.resume();assert.equal(h.spoken.length,2);assert.equal(h.spoken[1].text,chunks[1]);
});

test('late callbacks from stopped or replaced speech cannot resume an old question',t=>{
 const h=harness(t);h.reader.play('Old question with many details. '.repeat(30));const old=h.spoken[0];old.onstart();
 h.reader.stop();const count=h.spoken.length;old.onend();old.onerror({error:'interrupted'});
 assert.equal(h.spoken.length,count);assert.equal(h.last(),'idle');assert.deepEqual(h.errors,['']);
 h.reader.play('New question.');const newest=h.spoken.at(-1),stateCount=h.states.length;
 old.onstart();old.onend();old.onerror({error:'audio-busy'});
 assert.equal(h.states.length,stateCount);assert.equal(h.spoken.at(-1),newest);assert.deepEqual(h.errors,['','']);
 newest.onstart();newest.onend();assert.equal(h.last(),'ended');
});

test('an initially missing voice list does not block speech',t=>{
 for(const getVoices of [true,false]){
  const h=harness(t,{getVoices});h.reader.play('Read the full task.');
  assert.equal(h.spoken.length,1);assert.equal(h.spoken[0].lang,'en-CA');assert.equal(h.spoken[0].voice,undefined);
  h.spoken[0].onstart();h.spoken[0].onend();assert.equal(h.last(),'ended');
 }
});

test('voice selection prefers a local Canadian English voice',t=>{
 const voices=[{lang:'fr-CA',localService:true,default:true},{lang:'en-US',localService:false,default:true},{lang:'en-GB',localService:true},{lang:'en-CA',localService:true}];
 const h=harness(t,{voices});h.reader.play('Scenario and task.');
 assert.equal(h.spoken[0].voice,voices[3]);assert.equal(h.spoken[0].lang,'en-CA');
});

test('speech errors expose recovery and a subsequent play can succeed',t=>{
 for(const error of ['not-allowed','audio-busy','synthesis-unavailable']){
  const h=harness(t);h.reader.play('Scenario.');h.spoken[0].onerror({error});
  assert.equal(h.last(),'error');assert.ok(h.errors.at(-1).length>0);
  h.reader.play('Retry scenario.');assert.equal(h.errors.at(-1),'');h.spoken[1].onstart();h.spoken[1].onend();assert.equal(h.last(),'ended');
 }
});

test('a synchronous speak failure does not leave the reader loading',t=>{
 const h=harness(t,{speakError:new Error('No synthesis engine')});
 assert.doesNotThrow(()=>h.reader.play('Scenario.'));assert.equal(h.last(),'error');assert.match(h.errors.at(-1),/unavailable/i);
});

test('speech that never starts times out, and late start/end cannot revive it',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const h=harness(t);h.reader.play('Scenario.');const old=h.spoken[0];
 t.mock.timers.tick(101);assert.equal(h.last(),'error');const count=h.states.length;
 old.onstart();old.onend();assert.equal(h.states.length,count);assert.equal(h.spoken.length,1);
});

test('every later chunk retains startup timeout protection',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const h=harness(t);h.reader.play('Detailed scenario sentence. '.repeat(30));
 h.spoken[0].onstart();h.spoken[0].onend();assert.equal(h.spoken.length,2);
 t.mock.timers.tick(101);assert.equal(h.last(),'error');assert.match(h.errors.at(-1),/did not start/i);
});

test('pause before speech starts and resume retains timeout recovery',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const h=harness(t);h.reader.play('Scenario.');h.reader.pause();
 t.mock.timers.tick(101);assert.equal(h.last(),'paused');
 h.reader.resume();t.mock.timers.tick(101);assert.equal(h.last(),'error');assert.match(h.errors.at(-1),/did not start/i);
});

test('dispose cancels playback and blocks late callbacks or new playback',t=>{
 t.mock.timers.enable({apis:['setTimeout']});const h=harness(t);h.reader.play('Details. '.repeat(100));const old=h.spoken[0];
 h.reader.dispose();const calls=h.calls.length,states=h.states.length,errors=h.errors.length;
 old.onstart();old.onend();old.onerror({error:'interrupted'});h.reader.play('Should not speak.');t.mock.timers.tick(1000);
 assert.equal(h.calls.length,calls);assert.equal(h.spoken.length,1);assert.equal(h.states.length,states);assert.equal(h.errors.length,errors);
});

test('empty text stays idle without queuing any speech',t=>{
 const h=harness(t);h.reader.play(' \n\t ');assert.equal(h.last(),'idle');assert.equal(h.spoken.length,0);
});
