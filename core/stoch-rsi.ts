import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import type {History,DailyBar} from "../collectors/us-etf-history.ts";
export const STOCH_SETTINGS={rsi:14,stoch:14,k:3,d:3,overbought:80,oversold:20} as const;
type Point={k:number;d:number};
const avg=(x:number[])=>x.reduce((a,b)=>a+b,0)/x.length;
const rsi=(g:number,l:number)=>l===0?g===0?50:100:100-100/(1+g/l);
/** Wilder RSI (SMA seed), Stoch RSI on RSI range, SMA K and SMA D.
 * Undefined zero-range windows stay null; never substitute a trading signal. */
export function stochRsi(closes:readonly number[]):(Point|null)[]{
 const n=14,out:(Point|null)[]=closes.map(()=>null);
 if(closes.length<=n||closes.some(c=>!Number.isFinite(c)||c<=0))return out;
 const rs:(number|null)[]=closes.map(()=>null),raw:(number|null)[]=closes.map(()=>null),ks:(number|null)[]=closes.map(()=>null);
 let g=0,l=0;for(let i=1;i<=n;i++){const d=closes[i]-closes[i-1];g+=Math.max(d,0)/n;l+=Math.max(-d,0)/n;}rs[n]=rsi(g,l);
 for(let i=n+1;i<closes.length;i++){const d=closes[i]-closes[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;rs[i]=rsi(g,l);}
 for(let i=2*n-1;i<rs.length;i++){const w=rs.slice(i-n+1,i+1) as number[],lo=Math.min(...w),hi=Math.max(...w);if(hi>lo)raw[i]=100*(rs[i]!-lo)/(hi-lo);}
 for(let i=2;i<raw.length;i++){const w=raw.slice(i-2,i+1);if(w.every(x=>x!==null))ks[i]=avg(w as number[]);}
 for(let i=2;i<ks.length;i++){const w=ks.slice(i-2,i+1);if(w.every(x=>x!==null))out[i]={k:ks[i]!,d:avg(w as number[])};}
 return out;
}
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
const week=(t:number)=>{const d=new Date(t*1000),offset=(d.getUTCDay()+6)%7;return t-offset*86400;};
export type Momentum={frame:"D"|"W";status:"INDICATIVE"|"UNAVAILABLE";asOf:string|null;sampleCount:number;k:number|null;d:number|null;deltaK:number|null;deltaD:number|null;zone:"OVERBOUGHT"|"OVERSOLD"|"MID"|"UNKNOWN";cross:"BULLISH"|"BEARISH"|"NONE"|"UNKNOWN";zoneChange:"ENTERED_OVERBOUGHT"|"LEFT_OVERBOUGHT"|"ENTERED_OVERSOLD"|"LEFT_OVERSOLD"|"NONE"|"UNKNOWN";reason:string};
export const emptyMomentum=(frame:"D"|"W",reason:string):Momentum=>({frame,status:"UNAVAILABLE",asOf:null,sampleCount:0,k:null,d:null,deltaK:null,deltaD:null,zone:"UNKNOWN",cross:"UNKNOWN",zoneChange:"UNKNOWN",reason});
const zone=(x:number)=>x>=80?"OVERBOUGHT":x<=20?"OVERSOLD":"MID";
function summarize(frame:"D"|"W",bars:DailyBar[]):Momentum{
 const series=stochRsi(bars.map(b=>b.close)),a=series.at(-1),p=series.at(-2);
 if(!a||!p)return {...emptyMomentum(frame,"Need consecutive defined Stoch RSI readings; minimum 33 completed bars, flat RSI range unavailable"),sampleCount:bars.length,asOf:bars.length?day(bars.at(-1)!.time):null};
 const z=zone(a.d),old=zone(p.d);
 const zoneChange=z===old?"NONE":z==="OVERBOUGHT"?"ENTERED_OVERBOUGHT":z==="OVERSOLD"?"ENTERED_OVERSOLD":old==="OVERBOUGHT"?"LEFT_OVERBOUGHT":"LEFT_OVERSOLD";
 return {frame,status:"INDICATIVE",asOf:day(bars.at(-1)!.time),sampleCount:bars.length,k:a.k,d:a.d,deltaK:a.k-p.k,deltaD:a.d-p.d,zone:z,cross:p.k<=p.d&&a.k>a.d?"BULLISH":p.k>=p.d&&a.k<a.d?"BEARISH":"NONE",zoneChange,reason:"Completed contiguous official-calendar tail only; Wilder seed and provider adjustment/chart parity unverified"};
}
export function equityMomentum(h:History,now:Date):Momentum[]{
 const expected=expectedHomeEtfSession(now);
 if(h.status!=="CURRENT"||h.asOf!==expected||!expected)return ["D","W"].map(f=>emptyMomentum(f as "D"|"W","Current history unavailable"));
 // No estimated holidays or data gaps admitted into indicator seed.
 const bars:DailyBar[]=[];let i=h.bars.length-1;
 for(let t=Date.parse(expected+"T00:00:00Z")/1000;i>=0;t-=86400){const d=day(t);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")break;if(scheduledUsEquityCloseHourET(d)===null)continue;const b=h.bars[i];if(b.time!==t)break;bars.unshift(b);i--;}
 const grouped=new Map<number,DailyBar[]>();for(const b of bars){const k=week(b.time);grouped.set(k,[...(grouped.get(k)??[]),b]);}
 const weekly:DailyBar[]=[];
 for(const [start,rows] of grouped){
 const dates=Array.from({length:5},(_,j)=>start+j*86400).filter(t=>scheduledUsEquityCloseHourET(day(t))!==null);
 if(dates.some(t=>usEquitySessionCalendarBasis(day(t))!=="OFFICIAL_NYSE_2026_2028"))continue;
 if(dates.length&&dates.at(-1)!<=Date.parse(expected+"T00:00:00Z")/1000&&dates.length===rows.length&&dates.every((t,j)=>rows[j].time===t))weekly.push(rows.at(-1)!);
 }
 return [summarize("D",bars),summarize("W",weekly)];
}
