import {compactOfficialObservations} from "../collectors/official-observation-packing.ts";
import {packFourHour} from "../collectors/four-hour.ts";
import {marketInput,HISTORY,FOUR_H_CORE} from "./hosted-market-pilot.ts";
import {packTwelveHistory,parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
// Cache-only maintenance. Never delete observations, replace source dates,
// change quota counters or rebuild history from a different provider.
function repackMarketOnly(cache:any,now:Date){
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
 const fourHour={...raw.fourHour};
 for(const symbol of FOUR_H_CORE){
  const previous=p.fourHour[symbol];if(!previous||previous?.payload?.format==="PACKED_4H_GZIP_V1")continue;
  try{const packed=packFourHour(symbol,previous,now);
   if(Buffer.byteLength(JSON.stringify(packed))<Buffer.byteLength(JSON.stringify(previous))){fourHour[symbol]=packed;results.push({id:"four-hour|"+symbol,status:"REPACKED"});}
   else results.push({id:"four-hour|"+symbol,status:"RETAINED"});
  }catch{results.push({id:"four-hour|"+symbol,status:"RETAINED_INVALID"});}
 }
 const next={...cache,entries:{...cache.entries,"market-pilot":{...cacheEntry({...raw,history,fourHour},now,original),checkedAt:original.checkedAt,changedAt:original.changedAt}}};
 const savedBytes=Buffer.byteLength(JSON.stringify(cache))-Buffer.byteLength(JSON.stringify(next));
 return savedBytes>0&&results.some(x=>x.status==="REPACKED")?{payload:next,results,savedBytes}:{payload:cache,results,savedBytes:0};
}

export function repackPrivateMarketCache(cache:any,now:Date){
 const market=repackMarketOnly(cache,now),official=compactOfficialObservations(market.payload);
 return {payload:official.payload,results:[...market.results,...official.results],savedBytes:market.savedBytes+official.savedBytes};
}
