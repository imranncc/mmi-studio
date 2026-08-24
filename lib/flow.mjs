import {simulationRunning,simulationTask} from './simulation.mjs';
export const ids=(prefix,n)=>Array.from({length:n},(_,i)=>prefix+String(i+1).padStart(2,'0'));
export const BASELINE=ids('B',3), GUIDED=ids('G',5), TRANSFER=ids('T',5), REPAIR=ids('R',3), EXIT=ids('E',10);
export const initialState=()=>({version:1,startedAt:null,completed:[],reviewed:[],drills:{},recall:{},active:null,exitStarted:false,integrityClosed:false,losses:{},reserves:{},exposed:false,hiddenProfiles:[],corrections:{},pauses:{},variations:[],focus:'',aiConsent:false,rehearsal:null,rehearsalHistory:[]});
export const attemptFor=(attempts,id,n=1)=>attempts.find(a=>a.exercise_id===id&&a.attempt_no===n);
export const baselineDone=(attempts)=>BASELINE.every(id=>attemptFor(attempts,id));
export const exitRecorded=(attempts)=>EXIT.every(id=>attemptFor(attempts,id));
export const reservedDone=(s,attempts)=>Object.values(s.reserves).every(id=>attemptFor(attempts,id));
export const exitFeedbackOpen=(s,attempts)=>exitRecorded(attempts)&&s.integrityClosed&&reservedDone(s,attempts);
export function feedbackOpen(s,attempts,a){
 if(s.active||simulationRunning(s))return false;
 if(s.exitStarted&&!exitFeedbackOpen(s,attempts))return false;
 if(a.exercise_id.startsWith('B'))return baselineDone(attempts);
 if(/^[EX]/.test(a.exercise_id))return exitFeedbackOpen(s,attempts);
 return true;
}
export const protectedNow=(s,attempts)=>!!s.active||simulationRunning(s)||(s.exitStarted&&!exitFeedbackOpen(s,attempts));
export const learningOpen=(s,attempts)=>!protectedNow(s,attempts)&&baselineDone(attempts);
// Extra Test room practice is independent of the course prerequisites. It must
// never replace an active recording, running circuit or protected exit block.
export const simulationStartOpen=(s,attempts)=>!protectedNow(s,attempts);
export function nextTask(s,attempts){
 if(s.active)return {kind:'case',id:s.active.id,attempt:s.active.attempt,title:'Your recording',chapter:s.active.id.startsWith('E')||s.active.id.startsWith('X')?'exit':'practice',active:true};
 const sim=simulationTask(s);if(sim)return sim;
 if(!s.startedAt)return {kind:'welcome',id:'welcome',title:'Your first small step',chapter:'baseline'};
 const review=(id,n)=>{const a=attemptFor(attempts,id,n);return a&&!s.reviewed.includes(a.id)?{kind:'review',id:a.id,exercise:id,title:'Listen, notice, improve',chapter:'practice'}:null;};
 for(const id of BASELINE)if(!attemptFor(attempts,id))return {kind:'case',id,attempt:1,title:'Find your starting point',chapter:'baseline'};
 for(const id of BASELINE){const r=review(id,1);if(r)return r;}
 for(const id of ids('L',7).map((_,i)=>'L'+String(i+1).padStart(2,'0')))if(!s.completed.includes(id))return {kind:'lesson',id,title:'Build your toolkit',chapter:'essentials'};
 for(const id of ids('D',10))if(!s.drills[id]?.checked)return {kind:'drill',id,title:'Read the task',chapter:'essentials'};
 if(!s.completed.includes('recall'))return {kind:'recall',id:'recall',title:'Find three real experiences',chapter:'essentials'};
 for(let i=0;i<GUIDED.length;i++){
  const id=GUIDED[i];if(!attemptFor(attempts,id))return {kind:'case',id,attempt:1,title:'Try, learn, try again',chapter:'guided'};
  const r=review(id,1);if(r)return r;
  const drill='S'+String(i+1).padStart(2,'0');if(!s.completed.includes(drill))return {kind:'drill',id:drill,title:'One small speaking repair',chapter:'guided'};
  if(!attemptFor(attempts,id,2))return {kind:'case',id,attempt:2,title:'Put your repair into practice',chapter:'guided'};
  const retry=review(id,2);if(retry)return retry;
 }
 if(!s.completed.includes('meal'))return {kind:'pause',id:'meal',title:'Refuel and reset',minutes:60,chapter:'transfer'};
 for(const id of TRANSFER){
  if(!attemptFor(attempts,id))return {kind:'case',id,attempt:1,title:'Try it on something new',chapter:'transfer'};
  const r=review(id,1);if(r)return r;
  const drill={T01:'S06',T02:'S07',T05:'S08'}[id];if(drill&&!s.completed.includes(drill))return {kind:'drill',id:drill,title:'Make one useful repair',chapter:'transfer'};
 }
 for(const [id,title,minutes] of [['wind-down','Time to step away',180],['sleep','Rest is part of learning',480],['breakfast','Ease into the morning',60]])if(!s.completed.includes(id))return {kind:'pause',id,title,minutes,chapter:'rest'};
 for(const id of REPAIR){
  if(!s.completed.includes('warmup-'+id))return {kind:'warmup',id:'warmup-'+id,title:'Revisit one earlier repair',chapter:'repair'};
  if(!attemptFor(attempts,id))return {kind:'case',id,attempt:1,title:'A fresh chance to apply it',chapter:'repair'};
  const r=review(id,1);if(r)return r;
 }
 if(!s.completed.includes('exit-break'))return {kind:'pause',id:'exit-break',title:'A quiet moment before the test',minutes:30,chapter:'exit'};
 if(!s.exitStarted)return {kind:'exit-brief',id:'exit-brief',title:'Your independent practice test',chapter:'exit'};
 for(const id of EXIT){
  if(id==='E06'&&!s.completed.includes('midpoint'))return {kind:'pause',id:'midpoint',title:'Halfway. Take five minutes.',minutes:5,chapter:'exit',mandatory:true};
  if(!attemptFor(attempts,id))return {kind:'case',id,attempt:1,title:'Independent practice',chapter:'exit'};
 }
 if(!s.integrityClosed)return {kind:'integrity',id:'integrity',title:'Check your recordings',chapter:'exit'};
 for(const primary of Object.keys(s.reserves).sort())if(!attemptFor(attempts,s.reserves[primary]))return {kind:'case',id:s.reserves[primary],attempt:1,title:'Authorized technical replacement',chapter:'exit'};
 return {kind:'readout',id:'readout',title:'Look at the whole picture',chapter:'readout'};
}
export function reserveAssignments(losses){
 const assigned={};for(let i=1;i<=5;i++){const family=[`E0${i}`,`E${String(i+5).padStart(2,'0')}`];const lost=family.filter(id=>losses[id]);if(lost.length)assigned[lost[0]]='X0'+i;}return assigned;
}
export function exitResult(s,attempts){
 if(!exitFeedbackOpen(s,attempts))return {status:'pending',strong:0,total:10,reason:'Finish the recording and integrity stages before review.'};
 const slots=EXIT.map(id=>{const key=s.reserves[id]||id;const a=attemptFor(attempts,key);return {id,replacement:s.reserves[id]||null,attempt:a};});
 const ratings=slots.map(x=>x.attempt?.human_rating?JSON.parse(x.attempt.human_rating):null);
 if(slots.some(x=>!x.attempt||x.attempt.mode==='technical_loss'||(s.losses[x.id]&&!s.reserves[x.id])))return {status:'incomplete',strong:0,total:10,reason:'One or more assigned opportunities remain technically unresolved.'};
 if(ratings.some(r=>!r||r.communication==='not_assessed'||r.task===null||r.task===undefined))return {status:'pending',strong:ratings.filter(r=>r?.task===3&&r?.communication==='clear').length,total:10,reason:'The spoken result needs a recorded judgment for every opportunity. Transcript feedback alone cannot establish spoken clarity.'};
 const concerns=ratings.some(r=>r.concern||r.dispute);
 const strong=ratings.filter(r=>r.task===3&&r.communication==='clear').length;
 const meets=strong>=9&&ratings.every(r=>r.task>=2&&r.communication==='clear')&&!concerns;
 return {status:concerns?'pending':meets?'meets':'not_yet',strong,total:10,exposed:s.exposed,reviewStatus:ratings.every(r=>r.source==='human')?'single-reviewer provisional':'self-rated provisional',reason:s.exposed?'Prior exposure was reported; this is not a clean unseen-test result.':'This is the authored practice benchmark, not a school mark or admission prediction.'};
}
