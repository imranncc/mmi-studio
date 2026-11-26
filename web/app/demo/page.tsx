export default function DemoLogin(){
 return <main className="card" style={{maxWidth:520,margin:'10vh auto',padding:32}}>
  <h1>MMI Studio</h1><p>Try a fictional interview practice session. Use sample answers only. Both profiles are accessible on this machine.</p>
  {['Learner A','Learner B'].map((name,i)=><form key={name} method="post" action={'/demo/session?learner='+(i+1)}><button className="button primary" style={{marginTop:12}}>Continue as {name}</button></form>)}
 </main>
}
