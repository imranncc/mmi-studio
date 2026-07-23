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