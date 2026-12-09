import {HISTORY_SYMBOLS,type HistorySymbol,type History,type DailyBar} from "./us-etf-history.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {quantSession} from "../core/quant-readiness.ts";
import {analyzeHistory} from "../core/history-analytics.ts";
import {equityMomentum} from "../core/stoch-rsi.ts";
import {parseTwelveHistory} from "./twelve-data-history.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
export function parseYfinancePersonal(symbol:HistorySymbol,input:unknown,now:Date):History{
 const r=obj(input),expected=expectedHomeEtfSession(now),retrieved=Date.parse(String(r.retrievedAt??""));
 if(!(HISTORY_SYMBOLS as readonly string[]).includes(symbol)||!expected||r.symbol!==symbol||r.source!=="yahoo-secondary-yfinance"||r.basis!=="provider_close_unverified"||r.adjustment!=="auto_adjust_false_provider_basis_unverified"||r.quantEligible!==false||!Number.isFinite(retrieved)||retrieved>+now||!Array.isArray(r.bars)||!r.bars.length||r.bars.length>3000)throw Error("Invalid secondary record");
 const bars:DailyBar[]=[];
 for(const x of r.bars){
  const b=obj(x),d=b.date,t=typeof d==="string"?Date.parse(d+"T00:00:00Z")/1000:NaN;
  if(!Number.isFinite(t)||day(t)!==d||d>expected||quantSession(d)===false||bars.length&&t<=bars.at(-1)!.time)throw Error("Invalid or unordered session");
  if(![b.open,b.high,b.low,b.close,b.volume].every(v=>typeof v==="number"&&Number.isFinite(v))||Math.min(b.open,b.high,b.low,b.close)<=0||b.low>Math.min(b.open,b.close)||b.high<Math.max(b.open,b.close)||b.volume<0)throw Error("Invalid OHLCV");
  bars.push({time:t,open:b.open,high:b.high,low:b.low,close:b.close,volume:b.volume});
 }
 const asOf=day(bars.at(-1)!.time),recent:string[]=[];
 for(let t=Date.parse(expected+"T00:00:00Z")/1000;recent.length<6;t-=86400){
  const d=day(t),session=quantSession(d);if(session===null)throw Error("Unknown recent calendar");if(session)recent.push(d);
 }
 const dates=new Set(bars.map(b=>day(b.time))),missingRecentSessions=recent.filter(d=>!dates.has(d));
 if(r.asOf!==asOf)throw Error("As-of mismatch");
 return {symbol,source:"yahoo-secondary",sourceUrl:"https://finance.yahoo.com/quote/"+symbol+"/history/",basis:"provider_close_unverified",retrievedAt:new Date(retrieved).toISOString(),expectedSession:expected,asOf,status:asOf!==expected?"STALE":missingRecentSessions.length?"GAPPED":"CURRENT",missingRecentSessions,bars};
}
export function comparePrivateHistory(a:History,b:History){
 const unavailable=(reason:string)=>({status:"UNAVAILABLE",reason,overlap:0,maxCloseDifferencePct:null,maxReturnDifferencePp:null});
 if(a.symbol!==b.symbol||a.status!=="CURRENT"||b.status!=="CURRENT"||a.asOf!==b.asOf)return unavailable("Both current same-symbol histories required");
 const left=new Map(a.bars.map(x=>[x.time,x])),other=new Map(b.bars.map(x=>[x.time,x.close])),tail:DailyBar[]=[];
 for(let t=Date.parse(a.asOf+"T00:00:00Z")/1000;tail.length<60;t-=86400){
  const session=quantSession(day(t));if(session===null)break;
  if(!session){if(left.has(t)||other.has(t))break;continue;}
  const bar=left.get(t);if(!bar||!other.has(t))break;
  tail.unshift(bar);
 }
 if(tail.length<20)return unavailable("Require 20–60 matching contiguous recent sessions");
 let maxCloseDifferencePct=0,maxReturnDifferencePp=0;
 for(let i=0;i<tail.length;i++){
  const x=tail[i],y=other.get(x.time)!;
  maxCloseDifferencePct=Math.max(maxCloseDifferencePct,Math.abs(x.close/y-1)*100);
  if(i){const prior=tail[i-1],yp=other.get(prior.time)!;maxReturnDifferencePp=Math.max(maxReturnDifferencePp,Math.abs(x.close/prior.close-y/yp)*100);}
 }
 return {status:maxCloseDifferencePct<=0.5&&maxReturnDifferencePp<=0.25?"WITHIN_SCREENING_TOLERANCE":"DIFFERENCE_DETECTED",reason:"Diagnostic thresholds only; not adjustment or corporate-action certification",overlap:tail.length,maxCloseDifferencePct,maxReturnDifferencePp};
}
export function optionalPrimaryHistory(value:unknown):Record<string,unknown>{return obj(value);}
export function privateYfinanceReview(symbol:HistorySymbol,raw:unknown,primary:unknown,now:Date){
 const h=parseYfinancePersonal(symbol,raw,now),analysis=analyzeHistory(h,now);
 let parity:ReturnType<typeof comparePrivateHistory>|null=null;
 try{parity=comparePrivateHistory(h,parseTwelveHistory(symbol,primary,now));}catch{}
 return {symbol,source:"yahoo-secondary-yfinance",scope:"PRIVATE_PERSONAL_RESEARCH_ONLY",quantEligible:false,productionEligible:false,asOf:h.asOf,bars:h.bars.length,status:h.status,fullCalendarVerified:false,analysis,momentum:equityMomentum(h,now),parity};
}
