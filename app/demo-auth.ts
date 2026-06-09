import {headers} from 'next/headers';

// Only two fictional identities exist. Do not use this adapter in a hosted deployment.
export async function demoLearner(){
 const cookie=(await headers()).get('cookie')||'';
 const id=cookie.match(/(?:^|;\s*)mmi_demo=([12])(?:;|$)/)?.[1];
 if(!id)return null;
 return {userId:'demo-'+id,fullName:id==='1'?'Learner A':'Learner B'};
}
