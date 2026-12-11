// Personal Bursa technical context only. No shared research packets or trade signals.
import {calculateEmaBand,EMA_PERIODS,EMA_WIDTHS} from "../core/ema-sd-levels.ts";
import {stochRsi} from "../core/stoch-rsi.ts";
import {inspectBursaHistory} from "../runtime/eodhd-probe.ts";
export const BURSA_SYMBOLS=["5347.KLSE","6742.KLSE","5141.KLSE"] as const;
export type BursaSymbol=typeof BURSA_SYMBOLS[number];
type Bar={date:string;open:number;high:number;low:number;close:number;adjusted_close:number;volume:number};
const day=(t:number)=>new Date(t).toISOString().slice(0,10);
const monday=(d:string)=>{const t=Date.parse(d),w=new Date(t).getUTCDay();return day(t-((w+6)%7)*86400000);};
export function bursaWindow(now:Date){
 const today=day(+now+8*3600000),end=Date.parse(today)-86400000;
 return {today,from:day(end-364*86400000),to:day(end)};
}
export function bursaPersonalHistory(symbol:string,raw:unknown,now:Date){
 if(!BURSA_SYMBOLS.includes(symbol as BursaSymbol))return null;
 const {today,from,to}=bursaWindow(now);
 if(inspectBursaHistory(raw,from,to)==="INVALID_RESPONSE")return null;
 const bars=(raw as Bar[]).map(({date,open,high,low,close,adjusted_close,volume})=>({date,open,high,low,close,adjusted_close,volume}));
 if(bars.some((b,i)=>[0,6].includes(new Date(b.date).getUTCDay())||i>0&&Date.parse(b.date)-Date.parse(bars[i-1].date)>7*86400000))return null;
 const last=bars.at(-1)!;
 // A full adjusted-close series is used consistently; raw OHLC is never mixed
 // into the indicator series. Adjusted prices are not executable MYR quotes.
 const weekly=new Map<string,Bar>();
 for(const b of bars)if(monday(b.date)<monday(today))weekly.set(monday(b.date),b);
 // The rolling one-year window can begin midweek; omit that first partial week.
 const weeks=[...weekly.values()].slice(1);
 const frame=(name:"D"|"W",rows:Bar[])=>{
  const closes=rows.map(x=>x.adjusted_close),p=stochRsi(closes).at(-1);
  const levels=EMA_PERIODS.map((period,i)=>{
   const b=calculateEmaBand(closes,period,EMA_WIDTHS[i]);
   return {period,multiplier:EMA_WIDTHS[i],sampleCount:rows.length,requiredReadySamples:period*5,warmup:b?.status??"INSUFFICIENT",ema:b?.ema??null,lower:b?.lower??null,upper:b?.upper??null};
  });
  return {frame:name,asOf:rows.at(-1)?.date??null,sampleCount:rows.length,adjustedClose:closes.at(-1)??null,bands:levels,stochRsiD:p?.d??null,qualification:"CALENDAR_UNVERIFIED" as const};
 };
 return {version:1,scope:"PERSONAL_ONLY" as const,source:"EODHD" as const,symbol,instrumentId:"MY:"+symbol.split(".")[0],currency:"MYR" as const,retrievedAt:now.toISOString(),asOf:last.date,rawClose:last.close,adjustedClose:last.adjusted_close,adjustment:"PROVIDER_ADJUSTED_CLOSE" as const,calendar:"UNVERIFIED" as const,ageDays:(Date.parse(today)-Date.parse(last.date))/86400000,bars,frames:[frame("D",bars),frame("W",weeks)]};
}
