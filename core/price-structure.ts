import type {History,DailyBar} from "../collectors/us-etf-history.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
const iso=(t:number)=>new Date(t).toISOString().slice(0,10);
const D=86400000;
const positive=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v)&&v>0;
const ohlc=(b:DailyBar)=>positive(b.open)&&positive(b.high)&&positive(b.low)&&positive(b.close)&&b.low<=Math.min(b.open,b.close)&&b.high>=Math.max(b.open,b.close);
const pct=(v:number,base:number)=>(v/base-1)*100;
/** Exact source-specific daily bars only. No mixed-provider or guessed OHLC. */
export type PriceStructureHistory=Pick<History,"status"|"asOf"|"retrievedAt"|"sourceUrl"|"bars">&{source:History["source"]|"massive-grouped-unadjusted"};
export function priceStructure(h:PriceStructureHistory,now:Date){
 if(h.status!=="CURRENT"||h.asOf!==expectedHomeEtfSession(now)||!Number.isFinite(Date.parse(h.retrievedAt))||Date.parse(h.retrievedAt)>+now||!h.bars.length)return null;
 const rows=h.bars,latest=rows.at(-1)!;
 if(day(latest.time)!==h.asOf||!positive(latest.close))return null;
 const byDay=new Map(rows.map(b=>[day(b.time),b]));
 if(byDay.size!==rows.length)return null;
 const end=Date.parse(h.asOf+"T00:00:00Z"),close=latest.close;
 // Only publish levels when every planned exchange session in the window is present.
 const window=(from:number,to:number):DailyBar[]|null=>{
  if(!Number.isFinite(from)||!Number.isFinite(to)||from>to||to-from>370*D)return null;
  const result:DailyBar[]=[];
  for(let t=from;t<=to;t+=D){
   const d=iso(t);
   if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")return null;
   const b=byDay.get(d),expected=scheduledUsEquityCloseHourET(d)!==null;
   if(expected){if(!b||!positive(b.close))return null;result.push(b);}
   else if(b)return null;
  }
  return result.length?result:null;
 };
 const lastN=(n:number)=>{const b=rows.slice(-n);return b.length===n&&window(Date.parse(day(b[0].time)),end)?.length===n?b:null;};
 const w=end-((new Date(end).getUTCDay()+6)%7)*D;
 const month=new Date(end),year=month.getUTCFullYear(),m=month.getUTCMonth(),monthStart=(offset:number)=>Date.UTC(year,m-offset,1);
 const levels:{label:string;value:number;date:string;kind:string}[]=[];
 const add=(label:string,value:unknown,date:string,kind:string)=>{if(positive(value))levels.push({label,value,date,kind});};
 const periodOpen=(label:string,start:number,finish:number)=>{const b=window(start,finish)?.[0];if(b&&ohlc(b))add(label,b.open,day(b.time),"OPEN");};
 const range=(label:string,b:DailyBar[]|null)=>{if(!b?.length||!b.every(ohlc))return;const high=b.reduce((a,x)=>x.high!>a.high!?x:a),low=b.reduce((a,x)=>x.low!<a.low!?x:a);add(label+" high",high.high,day(high.time),"HIGH");add(label+" low",low.low,day(low.time),"LOW");};
 const two=lastN(2),prior=two?.[0];if(prior){add("Previous close",prior.close,day(prior.time),"CLOSE");if(ohlc(prior)){add("Previous day high",prior.high,day(prior.time),"HIGH");add("Previous day low",prior.low,day(prior.time),"LOW");}}
 for(let i=0;i<4;i++)periodOpen(i?"Week open −"+i:"Week open",w-i*7*D,i?w-(i-1)*7*D-D:end);
 for(let i=0;i<6;i++)periodOpen(i?"Month open −"+i:"Month open",monthStart(i),i?monthStart(i-1)-D:end);
 periodOpen("Year open",Date.UTC(year,0,1),end);
 range("Previous week",window(w-7*D,w-D));range("Previous month",window(monthStart(1),monthStart(0)-D));
 const bars21=lastN(21),prior20=bars21?.slice(0,-1)??null;range("Prior 20D",prior20);
 const yearWindow=window(end-364*D,end);if(yearWindow)range("52W",yearWindow);
 const returns=Object.fromEntries([1,3,5,21,63,252].map(n=>{const b=lastN(n+1);return [n,b?pct(close,b[0].close):null];}));
 const y=levels.find(l=>l.label==="Year open"),wk=levels.find(l=>l.label==="Week open"),mo=levels.find(l=>l.label==="Month open");
 const atrBars=lastN(15);let atr14:number|null=null;
 if(atrBars?.every(ohlc)){const tr=atrBars.slice(1).map((b,i)=>Math.max(b.high!-b.low!,Math.abs(b.high!-atrBars[i].close),Math.abs(b.low!-atrBars[i].close)));atr14=tr.reduce((s,x)=>s+x,0)/14;}
 const patterns:string[]=[];
 const hi=levels.find(l=>l.label==="Prior 20D high"),lo=levels.find(l=>l.label==="Prior 20D low");
 if(hi&&lo&&ohlc(latest)){if(close>hi.value)patterns.push("20D breakout");else if(latest.high!>hi.value&&close<hi.value)patterns.push("Failed 20D breakout");if(close<lo.value)patterns.push("20D breakdown");else if(latest.low!<lo.value&&close>lo.value)patterns.push("Failed 20D breakdown");}
 if(prior&&ohlc(prior)&&ohlc(latest)&&latest.high!<=prior.high!&&latest.low!>=prior.low!)patterns.push("Inside day");
 const seven=lastN(7);if(seven?.every(ohlc)&&seven.slice(0,-1).every(b=>latest.high!-latest.low!<b.high!-b.low!))patterns.push("NR7");
 const above=levels.filter(l=>l.value>close).sort((a,b)=>a.value-b.value),below=levels.filter(l=>l.value<close).sort((a,b)=>b.value-a.value);
 const nearest=(a:typeof levels)=>a[0]?{...a[0],distancePct:pct(close,a[0].value),distanceAtr:atr14&&atr14>0?Math.abs(close-a[0].value)/atr14:null}:null;
 return {session:h.asOf,close,source:h.source,sourceUrl:h.sourceUrl,retrievedAt:h.retrievedAt,levels,returns,weekPct:wk?pct(close,wk.value):null,monthPct:mo?pct(close,mo.value):null,yearOpenPct:y?pct(close,y.value):null,atr14,atrBasis:"14-session mean true range",patterns,above:nearest(above),below:nearest(below)};
}
