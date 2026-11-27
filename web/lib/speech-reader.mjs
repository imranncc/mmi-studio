// Small utterances avoid browser cutoffs on long scenarios. No prompt text is
// discarded: joining the chunks reproduces the whitespace-normalized input.
export function speechChunks(text,maxLength=220){
 let remaining=String(text||'').replace(/\s+/g,' ').trim();const chunks=[];
 while(remaining){let end=Math.min(maxLength,remaining.length);
  if(end<remaining.length){const part=remaining.slice(0,end);const sentence=[...part.matchAll(/[.!?;:]\s/g)].at(-1);const space=part.lastIndexOf(' ');end=sentence&&sentence.index>maxLength/3?sentence.index+1:space>0?space:end;}
  chunks.push(remaining.slice(0,end).trim());remaining=remaining.slice(end).trim();
 }return chunks;
}
export function createSpeechReader({synthesis,Utterance,onState=(_value)=>{}, onError=(_message)=>{}, /* eslint-disable-line @typescript-eslint/no-unused-vars -- error callback intentionally ignores the message */startTimeoutMs=12000}){
 let generation=0,chunks=[],index=0,current=null,state='idle',watchdog=null,disposed=false,started=false;
 const setState=value=>{state=value;if(!disposed)onState(value);};
 const clearWatchdog=()=>{if(watchdog!==null){clearTimeout(watchdog);watchdog=null;}};
 function stop(notify=true){const owned=!!current||chunks.length>0;generation++;clearWatchdog();current=null;chunks=[];index=0;if(owned)synthesis.cancel();if(notify)setState('idle');else state='idle';}
 function fail(message){stop(false);setState('error');if(!disposed)onError(message);}
 function watchStart(){clearWatchdog();const token=generation,utterance=current;watchdog=setTimeout(()=>{if(!disposed&&token===generation&&current===utterance&&!started&&state!=='paused')fail('Speech did not start. Check your device’s sound and speech voices, then try again.');},startTimeoutMs);}
 function next(){
  if(disposed||state==='paused')return;
  if(index>=chunks.length){chunks=[];current=null;setState('ended');return;}
  const token=generation;const utterance=new Utterance(chunks[index]);current=utterance;started=false;
  const voices=synthesis.getVoices?.()||[];const english=voices.filter(v=>/^en(?:-|_)/i.test(v.lang));
  const voice=english.find(v=>v.localService&&/^en[-_]CA$/i.test(v.lang))||english.find(v=>v.localService&&v.default)||english.find(v=>v.localService)||english.find(v=>v.default)||english[0];
  if(voice)utterance.voice=voice;utterance.lang=voice?.lang||'en-CA';utterance.rate=1;utterance.pitch=1;utterance.volume=1;
  const valid=()=>!disposed&&token===generation&&current===utterance;
  utterance.onstart=()=>{if(!valid())return;started=true;clearWatchdog();if(state!=='paused')setState('playing');};
  utterance.onend=()=>{if(!valid())return;clearWatchdog();current=null;index++;if(state!=='paused')next();};
  utterance.onerror=event=>{if(!valid())return;fail(event.error==='not-allowed'?'Speech could not start. Press Text to speech again while this app is in front.':event.error==='audio-busy'?'Your device’s audio is busy. Stop other audio and try Text to speech again.':'Speech was interrupted or unavailable. You can restart the full question.');};
  watchStart();
  try{synthesis.speak(utterance);}catch{fail('Text to speech is unavailable on this device right now. Try again or reopen the studio.');}
 }
 return {
  play(text){if(disposed)return;stop(false);onError('');chunks=speechChunks(text);if(!chunks.length){setState('idle');return;}synthesis.cancel();synthesis.resume();setState('loading');next();},
  pause(){if(!['loading','playing'].includes(state))return;clearWatchdog();setState('paused');synthesis.pause();},
  resume(){if(state!=='paused')return;setState(started?'playing':'loading');synthesis.resume();if(!current)next();else if(!started)watchStart();},
  stop(){stop();},
  dispose(){stop(false);disposed=true;},
 };
}
