import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {fourHCacheKey} from "../core/bluebelly-4h-levels.ts";
import {parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
import {parseTwelveQuote,type QuoteSymbol} from "../collectors/twelve-data-quote.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import {readFourHour} from "../collectors/four-hour.ts";
import {parseNominal} from "../core/macro-conditions.ts";
import {PILOT_ETFS,type PilotEtf} from "../collectors/us-etf-history.ts";
export type Lane="compass"|"quote"|"history"|"fourhour"|"macro";
export type Job={lane:Lane;symbol:string;provider:"Twelve Data"|"FMP";key:string};
export type Inputs={compass:Record<string,unknown>;quotes:Record<string,unknown>;history:Record<string,unknown>;fourhour:Record<string,unknown>;macro:Record<string,unknown>;calendar:Record<string,unknown>};
export type Attempt={at:number;provider:Job["provider"];key:string};
const nowStamp=(x:unknown)=>x&&typeof x==="object"&&"retrievedAt" in x&&typeof x.retrievedAt==="string"?Date.parse(x.retrievedAt):NaN;
export const LIMITS={"Twelve Data":{minute:6,day:400},"FMP":{minute:2,day:80}} as const;
export function quotaAvailable(attempts:readonly Attempt[],provider:Job["provider"],now:Date){
 const a=attempts.filter(x=>x.provider===provider&&x.at>+now-86400000);
 // Future timestamps also count: a backwards clock cannot reset quota.
 return a.length<LIMITS[provider].day&&a.filter(x=>x.at>+now-60000).length<LIMITS[provider].minute;
}
export function planRefresh(input:Inputs,attempts:readonly Attempt[],now:Date,priority:readonly QuoteSymbol[]=[]){
 const jobs:Job[]=[];const expected=expectedHomeEtfSession(now);
 const add=(lane:Lane,symbol:string,provider:Job["provider"],due:boolean)=>{
 const key=lane+"|"+symbol;
 if(due&&!attempts.some(a=>a.key===key&&a.at>+now-5*60000))jobs.push({lane,symbol,provider,key});
 };
 for(const id of ["XAUUSD","USDJPY","EURUSD","SEMIS","SPX"] as CompassId[]){
 const raw=input.compass[id],q=parseCompassQuote(id,raw,now);
 add("compass",id,id==="SPX"?"FMP":"Twelve Data",q.status!=="LAST_SESSION"&&(q.status!=="RECENT"||+now-Date.parse(q.observedAt!)>=10*60000));
 }
 for(const s of [...new Set([...priority.filter(s=>s!=="SMH"),"QQQ","SPY","RSP","GLD","UUP","HYG","TLT"] as QuoteSymbol[])]){
 const raw=input.quotes[s] as {payload?:unknown;retrievedAt?:string}|undefined;
 const q=raw?parseTwelveQuote(s,raw.payload,new Date(raw.retrievedAt??""),now):null;
 add("quote",s,"Twelve Data",!q||q.status!=="LAST_SESSION"&&(q.status!=="RECENT"||+now-Date.parse(q.observedAt)>=10*60000));
 }
 for(const s of ["SPY","QQQ","SMH","GLD","UUP",...PILOT_ETFS.filter(s=>!["SPY","QQQ","SMH","GLD","UUP"].includes(s))] as PilotEtf[]){
 let h=null;try{h=parseTwelveHistory(s,input.history[s],now);}catch{}
 add("history",s,"Twelve Data",!!expected&&(!h||h.status!=="CURRENT"||h.asOf!==expected));
 }
 for(const s of ["XAU/USD","USD/JPY","EUR/USD","SPY","QQQ","SMH"]){
 const raw=input.fourhour[s],q=readFourHour(s,raw,now),retrieved=nowStamp(raw);
 const same=Number.isFinite(retrieved)&&fourHCacheKey(s,new Date(retrieved))===fourHCacheKey(s,now);
 add("fourhour",s,"Twelve Data",q.status!=="INDICATIVE"||!same);
 }
 const n=parseNominal(input.macro.nominal,now);
 add("macro","US_TREASURY","FMP",!!expected&&(!n||n.rows.at(-1)?.date!==expected));
 // Interleave lanes so quote requests cannot starve historical/4H acquisition.
 const order:Lane[]=["compass","history","fourhour","quote","macro"],ordered:Job[]=[];
 while(jobs.length){for(const lane of order){const i=jobs.findIndex(j=>j.lane===lane);if(i>=0)ordered.push(jobs.splice(i,1)[0]);}}
 return ordered;
}
