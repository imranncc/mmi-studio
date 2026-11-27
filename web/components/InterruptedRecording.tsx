'use client';
import {useEffect,useState} from 'react';
import type {ActiveSession} from '@/lib/types';
import {errText} from '@/lib/types';
import {Download,LoaderCircle,RotateCcw} from 'lucide-react';
import {AudioDraft,getDraft,deleteDraft} from '@/lib/drafts';
import {api,Notice,recordingHeaders,time} from './UI';
import {uploadRecording} from '@/lib/recording-upload.mjs';

export default function InterruptedRecording({active,onSaved}:{active:ActiveSession;onSaved:(data:unknown)=>void}){
 const [draft,setDraft]=useState<AudioDraft|null>(null),[checking,setChecking]=useState(true),[storageError,setStorageError]=useState(false),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false),[percent,setPercent]=useState(0);
 const simulation=!!active.simulationId;
 useEffect(()=>{let cancelled=false;getDraft(active.recordingId??'').then(d=>{if(!cancelled)setDraft(d&&d.blob.size>100?d:null);}).catch(()=>{if(!cancelled){setStorageError(true);setError('Could not check this device’s recovery storage. Reopen the app and try again before reporting a lost recording.');}}).finally(()=>{if(!cancelled)setChecking(false);});return()=>{cancelled=true;};},[active.recordingId]);
 function download(){if(!draft)return;const a=document.createElement('a');const url=URL.createObjectURL(draft.blob);a.href=url;a.download=`${active.id}-recovered.${draft.blob.type.includes('mp4')?(draft.blob.type.startsWith('video/')?'mp4':'m4a'):'webm'}`;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);}
 async function recover(){if(!draft||busy)return;setBusy(true);setError('');try{
  const data=await uploadRecording({blob:draft.blob,recordingId:active.recordingId??'',duration:draft.duration,recoverInterrupted:true,endInterruptedPractice:simulation,technicalNote:[draft.issue,draft.finished?'Recovered from this device after the app reopened.':'Partial recording recovered after an interruption; check completeness.'].filter(Boolean).join(' ')},recordingHeaders(),setPercent);await deleteDraft(active.recordingId??'').catch(()=>{});onSaved(data);
 }catch(e){setError(errText(e)||'Upload failed. Your recovery copy is retained.');}finally{setBusy(false);}}

 async function finishWithoutFile(){setBusy(true);setError('');try{onSaved(await api({action:'technical-loss',recordingId:active.recordingId??'',reason:'The application reopened after an interrupted recording. No recovery copy was found on this device; the original window is no longer available.',endInterruptedPractice:simulation}));}catch(e){setError(errText(e));}finally{setBusy(false);}}
 return <section className="card interrupted-recording"><span className="mini-icon"><RotateCcw size={24}/></span><h1>Let’s get you back to practice.</h1><p>The previous station’s time has ended. Reopening the app left that session unfinished.</p>
 {checking?<p role="status"><LoaderCircle className="spin" size={18}/> Checking this device for your recording…</p>:draft?<><Notice><strong>Your recording was found on this device.</strong><br/>{time(draft.duration)} · {(draft.blob.size/1024/1024).toFixed(1)} MiB{!draft.finished?' · Interrupted copy; may be incomplete':''}</Notice><p>{simulation?'Save this response and close the interrupted circuit. Your earlier recordings stay in your history, and no new station will start.':'Save this response under its original attempt. Your course will continue from the next step.'}</p><div className="button-row"><button className="button primary" disabled={busy} onClick={recover}>{busy?<><LoaderCircle className="spin" size={17}/>Saving your recording… {percent}%</>:simulation?'Save recording & return to Test room':'Save recovered response'}</button><button className="button secondary" disabled={busy} onClick={download}><Download size={17}/>Keep a device copy</button></div></>:!storageError?<><p>No recovery copy was found on this device. If the recording is still open on another device, save it there first. Otherwise you can close this interrupted attempt; earlier saved recordings remain in your history.</p><label className="check-label"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>The original recording window is no longer available.</span></label><button className="button primary" disabled={busy||!confirmed} onClick={finishWithoutFile}>{busy?'Saving…':simulation?'End interrupted practice & return to Test room':'Record interruption & continue'}</button></>:null}
 {error&&<Notice error>{error}</Notice>}</section>;
}
