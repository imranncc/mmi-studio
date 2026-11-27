'use client';
// These components synchronize imperative DOM, MediaRecorder, viewport and timer state across renders; the refs and effect-driven setState below are intentional runtime state, not render output.
/* eslint-disable react-hooks/refs, react-hooks/set-state-in-effect, react-hooks/exhaustive-deps */
import {useCallback,useEffect,useRef,useState} from 'react';
import {Camera,Mic,Square,LoaderCircle,Play,X} from 'lucide-react';
import {Notice} from './UI';
import {requestEquipmentMedia} from '../lib/equipment-media.mjs';

type CheckStatus='idle'|'connecting'|'ready'|'recording'|'stopping'|'playback';
export default function EquipmentCheck({onReady,captureVideo=true}:{onReady?:(ready:boolean)=>void;captureVideo?:boolean}){
 const [status,setStatus]=useState<CheckStatus>('idle'),[error,setError]=useState(''),[level,setLevel]=useState(0),[meterAvailable,setMeterAvailable]=useState(false),[secondsLeft,setSecondsLeft]=useState(10),[url,setUrl]=useState(''),[heard,setHeard]=useState(false),[confirmed,setConfirmed]=useState(false);
 const playback=useRef<HTMLMediaElement|null>(null),video=useRef<HTMLVideoElement|null>(null),media=useRef<MediaStream|null>(null),recorder=useRef<MediaRecorder|null>(null),ctx=useRef<AudioContext|null>(null),frame=useRef(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null),countdown=useRef<ReturnType<typeof setInterval>|null>(null),permission=useRef<AbortController|null>(null),objectUrl=useRef(''),alive=useRef(true),generation=useRef(0),readyCallback=useRef(onReady);
 readyCallback.current=onReady;
 const attachPreview=useCallback((node:HTMLVideoElement|null)=>{video.current=node;if(node&&media.current&&node.srcObject!==media.current)node.srcObject=media.current;},[]);
 const attachPlayback=useCallback((node:HTMLMediaElement|null)=>{playback.current=node;},[]);

 function clearTimers(){if(timer.current)clearTimeout(timer.current);timer.current=null;if(countdown.current)clearInterval(countdown.current);countdown.current=null;}
 function releaseDevices(){
  clearTimers();cancelAnimationFrame(frame.current);frame.current=0;
  const m=recorder.current;recorder.current=null;
  if(m){m.ondataavailable=null;m.onstop=null;m.onerror=null;if(m.state!=='inactive'){try{m.stop();}catch{}}}
  const stream=media.current;media.current=null;
  stream?.getTracks().forEach(track=>{track.onended=null;track.stop();});
  if(video.current)video.current.srcObject=null;
  const context=ctx.current;ctx.current=null;if(context&&context.state!=='closed')void context.close().catch(()=>{});
 }
 function discard(){
  generation.current++;permission.current?.abort();permission.current=null;releaseDevices();
  if(playback.current){playback.current.pause();playback.current.removeAttribute('src');playback.current.load();}
  if(objectUrl.current)URL.revokeObjectURL(objectUrl.current);objectUrl.current='';
 }
 function reset(){discard();setStatus('idle');setError('');setLevel(0);setMeterAvailable(false);setUrl('');setHeard(false);setConfirmed(false);readyCallback.current?.(false);}
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;discard();};},[]);
 useEffect(()=>{reset();},[captureVideo]);
 function current(token:number){return alive.current&&generation.current===token;}
 function fail(token:number,message:string){if(!current(token))return;discard();setStatus('idle');setLevel(0);setMeterAvailable(false);setError(message);setHeard(false);setConfirmed(false);readyCallback.current?.(false);}

 async function start(){
  reset();const token=generation.current;
  if(!navigator.mediaDevices?.getUserMedia){setError('Device access is unavailable here. Open MMI Studio in its app or a current browser over HTTPS, then try again.');return;}
  if(typeof MediaRecorder==='undefined'){setError('This browser cannot record a device check. Open MMI Studio in a current Safari or Chrome browser.');return;}
  setStatus('connecting');const controller=new AbortController();permission.current=controller;
  try{
   const stream=await requestEquipmentMedia({getUserMedia:constraints=>navigator.mediaDevices.getUserMedia(constraints),constraints:{audio:{echoCancellation:true},video:captureVideo?{facingMode:'user',width:{ideal:640},height:{ideal:360}}:false},signal:controller.signal});
   if(!current(token)){stream.getTracks().forEach(track=>track.stop());return;}
   permission.current=null;media.current=stream;
   if(!stream.getAudioTracks().some(track=>track.readyState==='live')||(captureVideo&&!stream.getVideoTracks().some(track=>track.readyState==='live'))){fail(token,'The requested device did not provide a live stream. Check your microphone and camera permissions, then try again.');return;}
   stream.getTracks().forEach(track=>{track.onended=()=>fail(token,'The device disconnected or permission was removed. Reconnect it, then run the check again.');});
   if(video.current){video.current.srcObject=stream;void video.current.play().catch(()=>{});}
   // A blocked level meter must not prevent the recording check itself.
   try{
    const context=new AudioContext();ctx.current=context;
    void context.resume().catch(()=>{});
    const analyser=context.createAnalyser();analyser.fftSize=256;context.createMediaStreamSource(stream).connect(analyser);
    const values=new Uint8Array(analyser.frequencyBinCount);
    const tick=()=>{if(!current(token)||media.current!==stream)return;setMeterAvailable(context.state==='running');analyser.getByteFrequencyData(values);setLevel(Math.min(1,values.reduce((a,b)=>a+b,0)/values.length/80));frame.current=requestAnimationFrame(tick);};tick();
   }catch{setMeterAvailable(false);}
   setStatus('ready');
  }catch(e:unknown){
   if(!current(token))return;
   const name=e instanceof Error?e.name:'';
   const devices=captureVideo?'camera and microphone':'microphone';
   const message=name==='NotAllowedError'||name==='SecurityError'?`Allow ${devices} access for MMI Studio in your browser or system privacy settings, then try again.`:name==='TimeoutError'?`The ${devices} permission request did not finish. Close any pending permission dialog, check access for MMI Studio, then try again.`:name==='NotFoundError'?`No available ${devices} was found. Connect your device, then try again.`:name==='NotReadableError'?`The ${devices} is busy or unavailable. Close other recording apps, then try again.`:`The ${devices} could not start. Check your device permissions and try again.`;
   fail(token,message);
  }
 }
 function finishRecording(){
  const m=recorder.current;if(!m||m.state==='inactive')return;
  clearTimers();setStatus('stopping');const token=generation.current;
  timer.current=setTimeout(()=>fail(token,'The recording did not finish. Try the device check again.'),5000);
  try{m.stop();}catch{fail(token,'The recording could not finish. Try the device check again.');}
 }
 function record(){
  const stream=media.current,token=generation.current;if(!stream)return;
  setError('');setHeard(false);setConfirmed(false);readyCallback.current?.(false);
  try{
   void ctx.current?.resume().catch(()=>{});
   const formats=captureVideo?['video/webm;codecs=vp8,opus','video/mp4','video/webm']:['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'];
   const mime=formats.find(type=>MediaRecorder.isTypeSupported(type));
   const m=new MediaRecorder(stream,{...(mime?{mimeType:mime}:{}),...(captureVideo?{videoBitsPerSecond:350000}:{}),audioBitsPerSecond:64000});
   const chunks:Blob[]=[];recorder.current=m;
   m.ondataavailable=e=>{if(current(token)&&e.data.size)chunks.push(e.data);};
   m.onstop=()=>{
    if(!current(token)||recorder.current!==m)return;
    const blob=new Blob(chunks,{type:m.mimeType});releaseDevices();setLevel(0);
    if(!blob.size){fail(token,'The check clip was empty. Run another check and speak before finishing.');return;}
    objectUrl.current=URL.createObjectURL(blob);setUrl(objectUrl.current);setStatus('playback');
   };
   m.onerror=()=>fail(token,'The recording check failed. Check your device connection, then try again.');
   m.start();setStatus('recording');setSecondsLeft(10);
   const deadline=Date.now()+10000;
   countdown.current=setInterval(()=>{if(current(token))setSecondsLeft(Math.max(0,Math.ceil((deadline-Date.now())/1000)));},200);
   timer.current=setTimeout(finishRecording,10000);
  }catch{fail(token,'Recording could not start in this browser. Retry the check, or open MMI Studio in a current Safari or Chrome browser.');}
 }
 const hasPlayback=status==='playback'&&!!url;
 return <div className="equipment-check">
  <div className="equipment-heading">{captureVideo?<Camera size={20}/>:<Mic size={20}/>}<h3>{captureVideo?'Camera & microphone check':'Microphone check'}</h3><span className="pill">Device only</span></div>
  <p>{captureVideo?'Check your framing and hear ten seconds of your own voice.':'Record ten seconds of your voice, then listen back.'} This clip stays on this device and is discarded when you leave this view.</p>
  <div className="equipment-preview">
   {captureVideo&&!hasPlayback&&<video ref={attachPreview} autoPlay muted playsInline/>}
   {!captureVideo&&!hasPlayback&&<div style={{display:'grid',placeItems:'center',padding:35}}><Mic size={44}/></div>}
   {hasPlayback&&(captureVideo?<video ref={attachPlayback} src={url} controls playsInline onPlaying={()=>setHeard(true)} onError={()=>setError('This clip could not play. Try another check in a current browser.')}/>:<audio ref={attachPlayback} src={url} controls onPlaying={()=>setHeard(true)} onError={()=>setError('This clip could not play. Try another check in a current browser.')} style={{width:'calc(100% - 24px)',margin:12}}/>)}
   <span role="status" aria-live="polite">{status==='recording'?<><i className="record-dot live"/>Recording check · {secondsLeft}s remaining</>:status==='stopping'?'Finishing your check…':status==='ready'?<><Mic size={15}/>{meterAvailable?<>Microphone level <meter aria-label="Microphone level" min="0" max="1" value={level}/></>:'Ready to record — listen back to verify your microphone'}</>:hasPlayback?'Replay with your speakers or headphones':captureVideo?'Camera preview':'Microphone preview'}</span>
  </div>
  <div className="button-row">
   {['idle','playback'].includes(status)&&<button type="button" className="button secondary" onClick={start}>{captureVideo?<Camera size={17}/>:<Mic size={17}/>} {hasPlayback?'Check again':captureVideo?'Enable camera & microphone':'Enable microphone'}</button>}
   {status==='connecting'&&<><span className="subtle" role="status"><LoaderCircle className="spin" size={18}/>Waiting for device permission…</span><button type="button" className="button secondary" onClick={reset}><X size={17}/>Cancel check</button></>}
   {status==='ready'&&<><button type="button" className="button primary" onClick={record}><Mic size={17}/>Record a 10-second check</button><button type="button" className="text-button" onClick={reset}>Cancel check</button></>}
   {status==='recording'&&<button type="button" className="button secondary" onClick={finishRecording}><Square size={17}/>Finish check</button>}
   {status==='stopping'&&<span className="subtle"><LoaderCircle className="spin" size={18}/>Preparing playback…</span>}
  </div>
  {hasPlayback&&<button type="button" className="button secondary" onClick={()=>playback.current?.play().catch(()=>setError('Playback could not start. Use the clip’s playback controls or run another check.'))}><Play size={17}/>Play check clip</button>}
  {hasPlayback&&<label className="check-label"><input type="checkbox" checked={confirmed} disabled={!heard} onChange={e=>{setConfirmed(e.target.checked);readyCallback.current?.(e.target.checked);}}/><span>I replayed this clip and {captureVideo?'could see myself and hear my voice clearly':'could hear my voice clearly'}.</span></label>}
  {error&&<Notice error>{error}</Notice>}
 </div>;
}
