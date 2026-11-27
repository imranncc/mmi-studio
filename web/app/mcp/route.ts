import {identity,bootstrap,json,AppError} from '@/lib/server';
export const dynamic='force-dynamic';
const tools=[{name:'get_learning_progress',description:'Read the signed-in learner’s MMI Studio progress and permitted review evidence. Future questions and closed feedback remain hidden. This does not start or change the study session.',annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true},inputSchema:{type:'object',properties:{},additionalProperties:false}}];
export async function POST(req:Request){
 try{const b=await req.json() as Record<string,unknown>;if(b.method==='notifications/initialized')return new Response(null,{status:202});
 if(b.method==='initialize')return json({jsonrpc:'2.0',id:b.id,result:{protocolVersion:'2024-11-05',capabilities:{tools:{}},serverInfo:{name:'mmi-studio',version:'1.0.0'}}});
 if(b.method==='tools/list')return json({jsonrpc:'2.0',id:b.id,result:{tools}});
 if(b.method==='tools/call'&&(b.params as Record<string,unknown>|undefined)?.name==='get_learning_progress'){
  const user=await identity();const data=await bootstrap(user.userId);return json({jsonrpc:'2.0',id:b.id,result:{content:[{type:'text',text:JSON.stringify({version:data.version,state:data.state,next:data.next,attempts:data.attempts,exitResult:data.exitResult,limits:'App records are a separate session. No claim of audio review from transcripts; do not reset or merge progress without resolving existing state.'})}]}});
 }
 return json({jsonrpc:'2.0',id:b.id,error:{code:-32601,message:'Method not found'}});
 }catch(e){return json({error:e instanceof AppError?e.message:'Request failed'},e instanceof AppError?e.status:400);}
}
