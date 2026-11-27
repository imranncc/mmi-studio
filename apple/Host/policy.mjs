export function includedAllowed(account,rates){
 if(account?.type!=='fixture'||rates?.ordinaryUsageAllowed!==true)return false;
 const buckets=Object.values(rates.rateLimitsByLimitId||{simulation:rates.rateLimits});
 return buckets.length>0&&buckets.every(b=>b&&!b.spendControlReached&&!b.rateLimitReachedType&&!b.credits?.hasCredits&&!b.credits?.unlimited&&(b.primary||b.secondary)&&[b.primary,b.secondary].filter(Boolean).every(w=>w.usedPercent<95));
}
