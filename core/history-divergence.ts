import {buildDivergenceRadar} from "./bluebelly-divergence-radar.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
import type {History} from "../collectors/us-etf-history.ts";
import type {MarketMonitorRow} from "../contracts/radar-input.ts";
import {macroRadarRows} from "./macro-radar-input.ts";
const ids:Record<string,string>={SPY:"spx-proxy",QQQ:"ndx",IWM:"russell",GLD:"gold-proxy",UUP:"dxy"};
/** Only current, same-provider pilot histories can enter this adapter. The
 * legacy radar remains a descriptive research engine, not a trade score. */
export function analyzeEtfDivergences(histories:readonly History[],now:Date,macroInput:unknown={}){
 const expected=expectedHomeEtfSession(now),rows:MarketMonitorRow[]=[],excluded:{symbol:string;reason:string}[]=[];
 const sourceSet=new Set(histories.filter(h=>h.status==="CURRENT"&&h.asOf===expected).map(h=>h.source));
 const counts=new Map<string,number>();for(const h of histories)counts.set(h.symbol,(counts.get(h.symbol)??0)+1);
 for(const h of histories){
  if(counts.get(h.symbol)!==1||h.status!=="CURRENT"||h.asOf!==expected||sourceSet.size!==1||!["yahoo-secondary","twelve-data"].includes(h.source)||h.basis!=="provider_close_unverified"||!Number.isFinite(Date.parse(h.retrievedAt))||Date.parse(h.retrievedAt)>+now){
   excluded.push({symbol:h.symbol,reason:"Duplicate, stale or mixed-provider history"});continue;
  }
  // Keep the contiguous official-calendar tail only. No older estimated
  // sessions may qualify a percentile or correlation comparison.
  const tail:History["bars"]=[];let i=h.bars.length-1;
  if(!expected){excluded.push({symbol:h.symbol,reason:"Calendar unavailable"});continue;}
  for(let t=Date.parse(expected+"T00:00:00Z")/1000;i>=0;t-=86400){
   const d=new Date(t*1000).toISOString().slice(0,10);
   if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")break;
   if(scheduledUsEquityCloseHourET(d)===null)continue;
   const b=h.bars[i];if(b.time!==t||!Number.isFinite(b.close)||b.close<=0)break;
   tail.unshift(b);i--;
  }
  if(tail.length<2){excluded.push({symbol:h.symbol,reason:"No matched official session tail"});continue;}
  rows.push({id:ids[h.symbol]??h.symbol.toLowerCase(),symbol:h.symbol,label:h.symbol,frequency:"daily",sourceName:h.source,sourceUrl:h.sourceUrl,asOf:h.asOf,last:tail.at(-1)!.close,points:tail});
 }
 const macroRows=macroRadarRows(macroInput,now);
 const radar=buildDivergenceRadar([...rows,...macroRows],[],now);
 return {status:rows.length||macroRows.length?"INDICATIVE" as const:"UNAVAILABLE" as const,expectedSession:expected,excluded,radar,reason:"ETF provider adjustment basis unverified; thresholds are descriptive research heuristics, not causal or trading verdicts."};
}
