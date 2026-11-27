'use client';
import {useEffect,useRef,ReactNode} from 'react';
import {X,Info} from 'lucide-react';
import {isNative,nativeStatus} from './native-connection';
import {createNativeMetadataMerge} from '@/lib/native-metadata.mjs';
interface ApiJson extends Record<string, unknown> { error?: string; result?: unknown; status?: string; jobId?: string; job?: string; }
export const time=(n:number)=>`${Math.floor(Math.max(0,n)/60)}:${String(Math.floor(Math.max(0,n)%60)).padStart(2,'0')}`;
export function Notice({children,error=false}:{children:ReactNode;error?:boolean}){return <div className={`notice ${error?'error':''}`} role={error?'alert':undefined}><Info size={18}/><div>{children}</div></div>;}
export function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){const ref=useRef<HTMLDialogElement>(null);useEffect(()=>{const node=ref.current;node?.showModal();return()=>{node?.close();};},[]);return <dialog ref={ref} className="modal" onCancel={onClose} onClick={e=>{if(e.target===ref.current)onClose();}}><div className="modal-header"><h2>{title}</h2><button className="icon-button" aria-label="Close" onClick={onClose}><X size={20}/></button></div><div className="modal-body">{children}</div></dialog>;}
let recordingWindow='';
export function recorderWindow(){if(!recordingWindow){try{recordingWindow=sessionStorage.getItem('mmi-recording-window')||crypto.randomUUID();sessionStorage.setItem('mmi-recording-window',recordingWindow);}catch{recordingWindow=crypto.randomUUID();}}return recordingWindow;}
export const recordingHeaders=()=>({'X-MMI-Recorder':recorderWindow()});
const mergeNativeMetadata=createNativeMetadataMerge(nativeStatus);
function withConnection(d:ApiJson){return mergeNativeMetadata(d,isNative());}
async function post(body:Record<string,unknown>,path:string){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...recordingHeaders()},body:JSON.stringify(body),signal:controller.signal});const d:ApiJson=await r.json() as ApiJson;if(!r.ok)throw new Error(d.error||'This request did not finish. Try again.');return withConnection(d);}catch(e){if(e instanceof Error&&e.name==='AbortError')throw new Error('The connection did not confirm this step. Checking saved progress before continuing; retry when connected.');throw e;}finally{clearTimeout(timer);}}
// Acceptance, not model completion, ends a send. Retain the id across an uncertain
// network response so pressing Send again cannot create a duplicate question.
export async function enqueueCoach(body:Record<string,unknown>){
 const fingerprint=JSON.stringify(body),digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fingerprint)),key='mmi-coach-send-v2-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');let saved:{fingerprint?:string;requestId?:string}|null=null;
 try{saved=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
 const requestId=saved?.fingerprint===fingerprint?saved.requestId:crypto.randomUUID();
 try{sessionStorage.setItem(key,JSON.stringify({fingerprint,requestId}));}catch{}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
 try{
  const r=await fetch('/api/coach',{method:'POST',headers:{'Content-Type':'application/json',...recordingHeaders()},body:JSON.stringify({...body,requestId}),signal:controller.signal});
  const d:ApiJson=await r.json() as ApiJson;
  if(!r.ok){if(r.status<500){try{sessionStorage.removeItem(key);}catch{}}throw new Error(d.error||'Your message was not accepted. Try again.');}
  try{sessionStorage.removeItem(key);}catch{}
  return {...d,jobId:d.jobId||d.job||requestId};
 }catch(e){if(e instanceof Error&&e.name==='AbortError')throw new Error('The connection did not confirm this send. Your draft is kept; try Send again to check the same request.');throw e;}finally{clearTimeout(timer);}
}
export async function syncPractice(){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const r=await fetch('/api/coach',{method:'POST',headers:{'Content-Type':'application/json',...recordingHeaders()},body:JSON.stringify({action:'sync-practice'}),signal:controller.signal});if(!r.ok)throw new Error('Automatic review is waiting for a connection.');return await r.json();}finally{clearTimeout(timer);}}
export async function api(body:Record<string,unknown>,path='/api/studio'){
 if(path!=='/api/coach')return post(body,path);
 const fingerprint=JSON.stringify(body),key='mmi-pending-coach';let saved:{fingerprint?:string;requestId?:string;at?:number}|null=null;
 try{saved=JSON.parse(sessionStorage.getItem(key)||'null');}catch{}
 const requestId=saved&&saved.fingerprint===fingerprint&&saved.requestId&&Date.now()-(saved.at??0)<900000?saved.requestId:crypto.randomUUID();
 sessionStorage.setItem(key,JSON.stringify({fingerprint,requestId,at:Date.now()}));
 let d=await post({...body,requestId},path);
 for(let count=0;count<450;count++){
  if(d.result){sessionStorage.removeItem(key);return d.result;}
  if(d.status==='failed'){sessionStorage.removeItem(key);throw new Error(d.error||'The tutor request did not finish. Try again.');}
  await new Promise(r=>setTimeout(r,2000));d=await get('/api/coach?job='+encodeURIComponent(requestId));
 }
 throw new Error('The request is taking longer than expected. Your work is saved. Reopen the tutor to check for its response.');
}
export async function get(path:string){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);try{const r=await fetch(path,{cache:'no-store',headers:recordingHeaders(),signal:controller.signal});const d:ApiJson=await r.json() as ApiJson;if(!r.ok)throw new Error(d.error||'This page could not be loaded.');return withConnection(d);}catch(e){if(e instanceof Error&&e.name==='AbortError')throw new Error('Connection timed out. Try again when you are online.');throw e;}finally{clearTimeout(timer);}}
export async function exportHandoff(){const d=await get('/api/studio?action=export');const url=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='MMI-Studio-tutor-handoff.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
