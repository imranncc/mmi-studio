import {spawn} from 'node:child_process';

// Always settle within the deadline, including a child that ignores termination.
export function runTranscription(python,args,{spawnProcess=spawn,timeout=600000,maxOutput=150000,env={}}={}){
 return new Promise((resolve,reject)=>{
  let child,out='',settled=false,timer,bytes=0;
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const finish=(error,value)=>{
   if(settled)return;
   settled=true;clearTimeout(timer);
   if(error){child?.kill('SIGKILL');reject(error);}else resolve(value);
  };
  try{child=spawnProcess(python,args,{stdio:['ignore','pipe','pipe'],env:{...env,HF_HUB_OFFLINE:'1'}});}
  catch{finish(new Error('Local transcription could not start.'));return;}
  timer=setTimeout(()=>finish(new Error('Local transcription did not finish in time.')),timeout);
  child.stdout.on('data',b=>{
   if(settled)return;
   const chunk=Buffer.from(b);
   bytes+=chunk.length;
   if(bytes>maxOutput)return finish(new Error('Local transcription returned too much output.'));
   try{out+=decoder.decode(chunk,{stream:true});}catch{finish(new Error('Invalid transcription encoding.'));}
  });
  child.stderr.resume();
  child.on('error',()=>finish(new Error('Local transcription could not start.')));
  // close, rather than exit, ensures the last stdout bytes have been drained.
  child.on('close',code=>{
   if(settled)return;
   try{
    if(code!==0)throw new Error();
    const result=JSON.parse(out+decoder.decode());
    if(typeof result.text!=='string'||!result.text.trim())throw new Error();
    finish(null,result.text);
   }catch{finish(new Error('Local transcription did not complete.'));}
  });
 });
}
