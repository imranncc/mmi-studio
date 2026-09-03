import app from 'vinext/server/app-router-entry';

// The preview is a simulated classroom on loopback. It is never a hosted login.
const demoWorker = {
 async fetch(request: Request, env: {ASSETS?: Fetcher}, ctx: ExecutionContext) {
  const url = new URL(request.url);
  if (!['127.0.0.1','localhost'].includes(url.hostname)) return new Response('Local demo only',{status:403});
  if (url.pathname==='/demo/session') {
   if (request.method!=='POST'||request.headers.get('Origin')!==url.origin) return new Response(null,{status:403});
   const learner=url.searchParams.get('learner');
   if (!['1','2','out'].includes(learner||'')) return new Response(null,{status:400});
   const headers=new Headers({Location:'/', 'Cache-Control':'no-store'});
   headers.append('Set-Cookie','mmi_demo='+learner+'; Path=/; HttpOnly; SameSite=Strict'+(learner==='out'?'; Max-Age=0':''));
   headers.append('Set-Cookie','mmi_scope='+crypto.randomUUID()+'; Path=/; SameSite=Strict');
   return new Response(null,{status:303,headers});
  }
  return app.fetch(request,env,ctx);
 }
};

export default demoWorker;
