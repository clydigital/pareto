import {downturnPersistence} from "./downturn-persistence.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {HistorySymbol} from "../collectors/us-etf-history.ts";
import {quantSession,verifiedSplitProvenance} from "./quant-readiness.ts";

export const PIZZINO_WATCH_SYMBOLS=["SPY","QQQ","IWM","DIA","RSP","SMH","SOXX","XLK","GLD","SLV","UUP","MAGS","NVDA","TSLA","MSTR","BTCUSDT"] as const;
export type WatchBar={date:string;open:number;high:number;low:number;close:number;volume?:number};
const DAY=86400000;
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
const valid=(b:WatchBar)=>[b.open,b.high,b.low,b.close].every(x=>Number.isFinite(x)&&x>0)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close);
const contiguous=(a:readonly WatchBar[],crypto:boolean)=>{if(!a.length)return false;const actual=new Set(a.map(b=>b.date));if(actual.size!==a.length)return false;for(let t=Date.parse(a[0].date);t<=Date.parse(a.at(-1)!.date);t+=DAY){const d=date(t),expected=crypto?true:quantSession(d);if(expected===null||actual.has(d)!==expected)return false;}return true;};
const max=(a:readonly WatchBar[])=>Math.max(...a.map(b=>b.high));
const min=(a:readonly WatchBar[])=>Math.min(...a.map(b=>b.low));
type State="MATCH"|"NO_MATCH"|"UNAVAILABLE";
const state=(x:boolean|null):State=>x===null?"UNAVAILABLE":x?"MATCH":"NO_MATCH";
export function pizzinoAt(a:readonly WatchBar[],i:number,crypto=false){
 const usable=(n:number)=>i>=n-1&&a.slice(i-n+1,i+1).every(valid)&&contiguous(a.slice(i-n+1,i+1),crypto);
 const s=a[i],p=i-3,b=a[p];
 let reversal:boolean|null=null,strong:boolean|null=null,sweep:boolean|null=null,highVolume:boolean|null=null,midpoint:boolean|null=null,top:boolean|null=null;
 if(usable(24)){const peak=max(a.slice(p-20,p+1));const low=b.low===min(a.slice(p-19,p+1))&&b.low/peak-1<=-.10;
  reversal=low&&[p+1,p+2,p+3].every(j=>a[j].high>a[j-1].high&&a[j].low>a[j-1].low);
  strong=reversal&&a[p-2].close>a[p-1].close&&a[p-1].close>b.close&&s.close>=a[p-2].close;
 }
 if(usable(3)){sweep=s.low<Math.min(a[i-1].low,a[i-2].low)&&s.close>a[i-1].close&&s.high>s.low&&(s.close-s.low)/(s.high-s.low)>=2/3;}
 if(sweep===false)highVolume=false;
 else if(sweep===true&&usable(61)){const volumes=a.slice(i-60,i).map(b=>b.volume);if(Number.isFinite(s.volume)&&volumes.every(v=>Number.isFinite(v)&&v!>0))highVolume=s.volume!>0&&s.volume!>=volumes.map(Number).sort((x,y)=>x-y)[53];}
 if(usable(21)){const w=a.slice(i-20,i),h=max(w),l=min(w),mid=(h+l)/2;midpoint=l/h<=.9&&a[i-1].close<mid&&s.close>=mid;}
 if(usable(255))top=b.high===max(a.slice(p-251,p+1))&&[p+1,p+2,p+3].every(j=>a[j].high<a[j-1].high&&a[j].low<a[j-1].low);
 return {reversal:state(reversal),lossRecapture:state(strong),sweep:state(sweep),highVolumeSweep:state(highVolume),midpointReclaim:state(midpoint),topWarning:state(top)};
}
export function parsePizzinoBtc(raw:unknown,now:Date):WatchBar[]{
 if(!Array.isArray(raw)||raw.length>400)throw Error("BTC_SCHEMA");
 const out:WatchBar[]=[];for(const x of raw){if(!Array.isArray(x)||x.length<7||!Number.isInteger(x[0])||x[0]%DAY!==0||x[6]!==x[0]+DAY-1||x[0]>+now)throw Error("BTC_BAR");
 if(x[6]>=+now)continue;const b={date:date(x[0]),open:Number(x[1]),high:Number(x[2]),low:Number(x[3]),close:Number(x[4]),volume:Number(x[5])};if(!valid(b)||!Number.isFinite(b.volume)||b.volume<0)throw Error("BTC_VALUE");out.push(b);}
 if(!out.length||out.some((b,i)=>i>0&&b.date<=out[i-1].date)||!contiguous(out,true))throw Error("BTC_GAP");return out;
}
export function pizzinoSignalWatch(history:Record<string,unknown>,cache:any,now:Date,expected:string|null){
 const utc=date(+now-DAY);const unavailable=()=>({reversal:"UNAVAILABLE",lossRecapture:"UNAVAILABLE",sweep:"UNAVAILABLE",highVolumeSweep:"UNAVAILABLE",midpointReclaim:"UNAVAILABLE",topWarning:"UNAVAILABLE"});
 // Calendar coverage begins in 2022. Older provider observations must not invalidate the verified suffix or be treated as verified.
 const verifiedWindow=(b:WatchBar[],crypto:boolean)=>{const a=crypto?b:b.filter(x=>x.date>="2022-01-01");return a.every(valid)&&contiguous(a,crypto)?a:[];};
 let benchmark:WatchBar[]=[];try{const raw=history.SPY as Record<string,unknown>;if(raw&&verifiedSplitProvenance(raw,now)){const h=parseTwelveHistory("SPY" as HistorySymbol,raw,now);const b=h.bars.map(x=>({date:date(x.time*1000),open:x.open!,high:x.high!,low:x.low!,close:x.close,volume:x.volume}));if(h.status==="CURRENT"&&b.at(-1)?.date===expected)benchmark=verifiedWindow(b,false);}}catch{}
 const g=cache?.quantPublic?.daily,stamp=Date.parse(g?.successAt??"");
 const cashYields=Array.isArray(g?.series?.DGS3MO)&&Number.isFinite(stamp)&&stamp<=+now&&+now-stamp<8*DAY?g.series.DGS3MO.filter((x:any)=>x?.date<=utc):[];
 const rows=PIZZINO_WATCH_SYMBOLS.map(symbol=>{
 const crypto=symbol==="BTCUSDT",session=crypto?utc:expected;
 let bars:WatchBar[]=[],asOf:string|null=null,observedAt:string|null=null,source:string|null=null;const blockers:string[]=[];
 try{if(crypto){const r=cache?.pizzinoBtc;if(!r||r.provider!=="Binance spot BTCUSDT"||!Array.isArray(r.raw)||!Number.isFinite(Date.parse(r.successAt))||Date.parse(r.successAt)>+now)throw Error("MISSING_BTC_HISTORY");bars=parsePizzinoBtc(r.raw,now);observedAt=r.successAt;source="Binance spot BTCUSDT / UTC";}
 else{const raw=history[symbol] as Record<string,unknown>;if(!raw)throw Error("MISSING_NATIVE_HISTORY");const h=parseTwelveHistory(symbol as HistorySymbol,raw,now);bars=h.bars.map(b=>({date:date(b.time*1000),open:b.open!,high:b.high!,low:b.low!,close:b.close,volume:b.volume}));observedAt=h.retrievedAt;source="Twelve Data native daily OHLCV";if(!verifiedSplitProvenance(raw,now))blockers.push("SPLIT_PROVENANCE_NOT_VERIFIED");if(h.status!=="CURRENT")blockers.push(h.status);}
 asOf=bars.at(-1)?.date??null;if(!session||asOf!==session)blockers.push("NOT_CURRENT_COMPLETED_SESSION");
 }catch(e){blockers.push(e instanceof Error&&/^(MISSING_BTC_HISTORY|MISSING_NATIVE_HISTORY)$/.test(e.message)?e.message:"INVALID_OR_UNSUPPORTED_HISTORY");}
 const current=!!asOf&&asOf===session&&!blockers.some(b=>["STALE","GAPPED","UNVERIFIED_CALENDAR","NOT_CURRENT_COMPLETED_SESSION","INVALID_OR_UNSUPPORTED_HISTORY"].includes(b));
 const signals=current?pizzinoAt(bars,bars.length-1,crypto):unavailable();
 const lastMatches:Record<string,string>={};if(current)for(let i=bars.length-1;i>=Math.max(0,bars.length-20);i--){for(const [k,v] of Object.entries(pizzinoAt(bars,i,crypto)))if(v==="MATCH"&&!lastMatches[k])lastMatches[k]=bars[i].date;}
 const verified=current&&!blockers.includes("SPLIT_PROVENANCE_NOT_VERIFIED")?verifiedWindow(bars,crypto):[];
 const downturn=downturnPersistence(verified,benchmark,cashYields);
 const downturnBlocker=downturn?null:!current?"CURRENT_SESSION_UNAVAILABLE":blockers.includes("SPLIT_PROVENANCE_NOT_VERIFIED")?"SPLIT_PROVENANCE_NOT_VERIFIED":verified.length<252?"INSUFFICIENT_VERIFIED_CONTIGUOUS_HISTORY": "INVALID_HISTORY";
 return {symbol,session,asOf,observedAt,source,downturn,downturnBlocker,status:current?"MEASURED_UNQUALIFIED":"UNAVAILABLE",signals,lastMatches,blockers};
 });
 return {version:1,checkedAt:now.toISOString(),scope:"OWNER_PRIVATE_RESEARCH_WATCH",qualified:0,rows};
}
