import {test} from 'node:test';
import assert from 'node:assert/strict';
import {includedAllowed} from './policy.mjs';
const account={type:'fixture'},base={ordinaryUsageAllowed:true,rateLimits:{primary:{usedPercent:10},credits:{hasCredits:false,unlimited:false}}};
test('included usage permits a healthy fictional session without credits',()=>assert.equal(includedAllowed(account,base),true));
test('missing or denied included usage fails closed',()=>{for(const v of [false,null,undefined])assert.equal(includedAllowed(account,{...base,ordinaryUsageAllowed:v}),false);});
test('API keys, paid credits, spend controls and near limits are rejected',()=>{
 assert.equal(includedAllowed({type:'apiKey'},base),false);
 for(const patch of [{credits:{hasCredits:true}},{credits:{unlimited:true}},{spendControlReached:true},{rateLimitReachedType:'rate_limit_reached'},{primary:{usedPercent:95}},{secondary:{usedPercent:100}}])assert.equal(includedAllowed(account,{...base,rateLimits:{...base.rateLimits,...patch}}),false);
});
