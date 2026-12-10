import {parseNominal} from "./macro-conditions.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
import type {MarketMonitorRow} from "../contracts/radar-input.ts";
// Explicit official series only. No arbitrary URLs, mixed vintages across
// sources, synthetic prices, or forward-filled missing observations.
const specs=[
 {id:"us10y-real",metric:"US10Y_REAL",symbol:"DFII10",source:"FRED DFII10 (observed by)",url:"https://fred.stlouisfed.org/series/DFII10",min:-5,max:30},
 {id:"hy-oas",metric:"US_HY_OAS",symbol:"BAMLH0A0HYM2",source:"FRED BAMLH0A0HYM2 (observed by)",url:"https://fred.stlouisfed.org/series/BAMLH0A0HYM2",min:0,max:100},
 {id:"ccc-oas",metric:"US_CCC_OAS",symbol:"BAMLH0A3HYC",source:"FRED BAMLH0A3HYC (observed by)",url:"https://fred.stlouisfed.org/series/BAMLH0A3HYC",min:0,max:100}
] as const;
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const validDay=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
type Point={date:string;value:number};
export function macroRadarRows(input:unknown,now:Date):MarketMonitorRow[]{
 const expected=expectedHomeEtfSession(now);if(!expected)return [];
 const root=obj(input),rows:MarketMonitorRow[]=[];
 const append=(id:string,symbol:string,label:string,sourceName:string,sourceUrl:string,points:Point[])=>{
  const p=points.filter(x=>x.date<=expected).sort((a,b)=>a.date.localeCompare(b.date)).slice(-100);const last=p.at(-1);
  if(!last||last.date!==expected)return; // No stale macro series masquerading as current.
  rows.push({id,symbol,label,sourceName,sourceUrl,frequency:"daily",asOf:last.date,last:last.value,points:p.map(x=>({time:Date.parse(x.date)/1000,close:x.value}))});
 };
 const nominal=parseNominal(root.nominal,now);
 if(nominal?.provider==="US Treasury"){
  const url="https://home.treasury.gov/treasury-daily-interest-rate-xml-feed";
  append("us2y","US02Y","US Treasury 2Y nominal","US Treasury",url,nominal.rows.map(r=>({date:r.date,value:r.year2})));
  append("us30y","US30Y","US Treasury 30Y nominal","US Treasury",url,nominal.rows.map(r=>({date:r.date,value:r.year30})));
 }
 const observations=Array.isArray(root.observations)&&root.observations.length<=10000?root.observations:[];
 for(const spec of specs){
  const byDay=new Map<string,{value:number;at:number;conflict:boolean}>();
  for(const raw of observations){const r=obj(raw);
   if(r.id!==spec.metric||r.unit!=="percent"||r.source!==spec.source||r.url!==spec.url||r.timeBasis!=="OBSERVED_BY_NOT_RELEASE_TIME"||!validDay(r.date)||r.date>expected||typeof r.value!=="number"||!Number.isFinite(r.value)||r.value<spec.min||r.value>spec.max)continue;
   const at=typeof r.publishedAt==="string"&&/^\d{4}-\d{2}-\d{2}T.*Z$/.test(r.publishedAt)?Date.parse(r.publishedAt):NaN;
   if(!Number.isFinite(at)||at>+now||at<Date.parse(r.date))continue;
   const prev=byDay.get(r.date);
   if(!prev||at>prev.at)byDay.set(r.date,{value:r.value,at,conflict:false});
   else if(at===prev.at&&prev.value!==r.value)prev.conflict=true;
  }
  if([...byDay.values()].some(x=>x.conflict))continue;
  append(spec.id,spec.symbol,spec.metric,spec.source,spec.url,[...byDay].map(([date,x])=>({date,value:x.value})));
 }
 return rows;
}
