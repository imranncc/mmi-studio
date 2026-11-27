'use client';
// These components synchronize imperative DOM, MediaRecorder, viewport and timer state across renders; the refs and effect-driven setState below are intentional runtime state, not render output.
/* eslint-disable react-hooks/set-state-in-effect */
import {RefObject,useEffect,useRef,useState} from 'react';
import {Volume2,Pause,Play,Square} from 'lucide-react';
import {createSpeechReader} from '@/lib/speech-reader.mjs';
export default function PromptSpeech({content}:{content:RefObject<HTMLDivElement|null>}){
 const [supported,setSupported]=useState<boolean|null>(null),[state,setState]=useState('idle'),[error,setError]=useState('');
 const reader=useRef<ReturnType<typeof createSpeechReader>|null>(null);
 useEffect(()=>{
  const available='speechSynthesis' in window&&'SpeechSynthesisUtterance' in window;setSupported(available);if(!available)return;
  const instance=createSpeechReader({synthesis:window.speechSynthesis,Utterance:window.SpeechSynthesisUtterance,onState:setState,onError:setError});reader.current=instance;
  const leave=()=>instance.stop();window.addEventListener('pagehide',leave);
  return()=>{window.removeEventListener('pagehide',leave);instance.dispose();reader.current=null;};
 },[]);
 const active=['loading','playing','paused'].includes(state);
 return <div className="prompt-speech"><div className="prompt-speech-controls">
 <button type="button" className="speech-button" disabled={supported!==true} onClick={()=>reader.current?.play(content.current?.innerText||'')} aria-label={active?'Restart text to speech from the beginning':'Text to speech'}><Volume2 size={19}/>{active?'Restart reading':'Text to speech'}</button>
 {active&&<><button type="button" className="speech-button compact" onClick={()=>state==='paused'?reader.current?.resume():reader.current?.pause()}>{state==='paused'?<Play size={16}/>:<Pause size={16}/>} {state==='paused'?'Resume':'Pause'}</button><button type="button" className="speech-button compact" onClick={()=>reader.current?.stop()}><Square size={15}/>Stop</button></>}
 </div><p className="speech-status" role="status">{supported===false?'Text to speech is unavailable in this browser.':error||state==='paused'&&'Reading paused.'||state==='loading'&&'Starting speech…'||state==='playing'&&'Reading the full scenario and task…'||state==='ended'&&'Finished reading.'||'Reads the full scenario and task. The timer keeps running.'}</p>{active&&<p className="speech-audio-note">Headphones help keep the reading out of your recording.</p>}</div>;
}
