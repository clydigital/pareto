import {scanEquityEma} from "./bluebelly-equity-ema.ts";
import type {History} from "../collectors/us-etf-history.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
/** Source-dated context only, never an execution-ready signal: adjustment
 * basis and historic calendar coverage are not independently verified. */
export function analyzeHistory(h:History,now:Date){
 const current=h.status==="CURRENT"&&h.asOf===expectedHomeEtfSession(now)&&Date.parse(h.retrievedAt)<=+now;
 if(!current)return {status:"UNAVAILABLE" as const,reason:"Stale or unverified session history",scan:null,returns:null};
 const scan=scanEquityEma(h.bars,"America/New_York",now);
 if(!scan||scan.recentSessionQuality?.status!=="VERIFIED")return {status:"UNAVAILABLE" as const,reason:"Incomplete session coverage",scan:null,returns:null};
 const last=h.bars.at(-1)!;
 const returns=Object.fromEntries([1,3,5].map(n=>[n,h.bars.length>n?(last.close/h.bars.at(-1-n)!.close-1)*100:null]));
 // Preserve numeric kernel outputs while suppressing short-warmup crossing
 // annotations. All other results remain explicitly indicative.
 const observations=scan.observations.map(o=>o.warmup==="READY"?o:{...o,windows:{"1":null,"3":null,"5":null},closeHolds:[],lastExit:null,priorBand:undefined});
 return {status:"INDICATIVE" as const,reason:"Provider close adjustment basis and chart parity unverified",scan:{...scan,observations},returns};
}
