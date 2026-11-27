// Completed work and failure notices survive transient network outages. A server
// rejection must end the queued operation, not leave the learner polling it.
export async function deliverJob(saved,{request,removePending}){
 const failure=saved.kind==='failure';
 try{
  await request(failure
   ?{action:'fail',job:saved.id,lease:saved.lease,reason:saved.reason||'error'}
   :{action:'complete',job:saved.id,lease:saved.lease,text:saved.text});
  await removePending();
  return {state:failure?'failed':'completed'};
 }catch(error){
  if(![400,404,409].includes(error.status))return {state:'retrying'};
  // A missing operation cannot be failed. For invalid or stale results, explicitly
  // close the running operation before deleting the only durable delivery record.
  if(!failure&&error.status!==404){
   try{await request({action:'fail',job:saved.id,lease:saved.lease,reason:'error'});}
   catch(failureError){if(![400,404,409].includes(failureError.status))return {state:'retrying'};}
  }
  await removePending();
  return {state:'rejected',status:error.status};
 }
}
