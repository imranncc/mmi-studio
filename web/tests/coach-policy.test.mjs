import test from 'node:test';
import assert from 'node:assert/strict';
import {coachPolicy,policyMatches,automaticJobId,publicCoachJob} from '../lib/coach-policy.mjs';

test('ordinary learning changes retain a request; privacy and recording boundaries do not',()=>{
 const state={aiConsent:true,hiddenProfiles:[],corrections:{},coachEpoch:2,completed:[],focus:''};
 const request={policy:coachPolicy(state)};
 assert.equal(policyMatches(request,{...state,completed:['L01'],focus:'A concrete next action'},13,12),true);
 assert.equal(policyMatches(request,{...state,aiConsent:false},13,12),false);
 assert.equal(policyMatches(request,{...state,hiddenProfiles:['role1']},13,12),false);
 assert.equal(policyMatches(request,{...state,corrections:{role1:{text:'Corrected fact'}}},13,12),false);
 assert.equal(policyMatches(request,{...state,coachEpoch:3},13,12),false);
 assert.equal(policyMatches({},state,13,12),false,'legacy jobs retain conservative invalidation');
});

test('automatic job identity is durable and public status never exposes work or source payloads',()=>{
 assert.equal(automaticJobId('transcribe','attempt1'),automaticJobId('transcribe','attempt1'));
 assert.notEqual(automaticJobId('transcribe','attempt1'),automaticJobId('feedback','attempt1'));
 const job=publicCoachJob({id:'job1',request:JSON.stringify({action:'chat',message:'Help with this',lessonId:'L02',profileId:'R01',attempt:'a',automatic:false,policy:'private policy',sources:['private full source']}),payload:'private model payload',status:'failed',created_at:1,updated_at:2,error:'Retry'});
 assert.deepEqual(job,{id:'job1',action:'chat',attempt:'a',lessonId:'L02',profileId:'R01',status:'failed',createdAt:1,updatedAt:2,error:'Retry',automatic:false,message:'Help with this'});
});
