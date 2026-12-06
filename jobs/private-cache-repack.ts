import {marketInput,HISTORY} from "./hosted-market-pilot.ts";
import {packTwelveHistory,parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
// Cache-only maintenance. Never delete observations, replace source dates,
// change quota counters or rebuild history from a different provider.
export function repackPrivateMarketCache(cache:any,now:Date){
 if(cache?.version!==1||!cache.entries||typeof cache.entries!=="object")throw Error("Invalid cache");
 const original=cache.entries["market-pilot"],raw=original?.value;
 if(!raw||typeof raw!=="object")return {payload:cache,results:[],savedBytes:0};
 const p=marketInput(cache),history={...raw.history},results:{id:string;status:string}[]=[];
 for(const symbol of HISTORY){
  if(!p.history[symbol])continue;
  try{
   const prior=parseTwelveHistory(symbol,p.history[symbol],now),packed=packTwelveHistory(symbol,p.history[symbol],now),after=parseTwelveHistory(symbol,packed,now);
   if(JSON.stringify(prior)!==JSON.stringify(after)||Buffer.byteLength(JSON.stringify(packed))>=Buffer.byteLength(JSON.stringify(p.history[symbol]))){results.push({id:symbol,status:"RETAINED"});continue;}
   history[symbol]=packed;results.push({id:symbol,status:"REPACKED"});
  }catch{results.push({id:symbol,status:"RETAINED_INVALID"});}
 }
 const next={...cache,entries:{...cache.entries,"market-pilot":{...cacheEntry({...raw,history},now,original),checkedAt:original.checkedAt,changedAt:original.changedAt}}};
 const savedBytes=Buffer.byteLength(JSON.stringify(cache))-Buffer.byteLength(JSON.stringify(next));
 return savedBytes>0&&results.some(x=>x.status==="REPACKED")?{payload:next,results,savedBytes}:{payload:cache,results,savedBytes:0};
}
