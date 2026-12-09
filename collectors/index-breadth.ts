import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import {buildDivergenceRadar} from "../core/bluebelly-divergence-radar.ts";
import type {BreadthSeries} from "../contracts/radar-input.ts";
export const BREADTH_URL="https://www.thetrading.tools/data/market_breadth/market_breadth.json";
export const BREADTH_PAGE="https://www.thetrading.tools/stocks-above-moving-average";
export const BREADTH_FIELDS=[["S5FI","spx_pct_above_50d","S&P 500 current members"],["S5TH","spx_pct_above_200d","S&P 500 current members"],["NDFI","ndx_pct_above_50d","Nasdaq 100 current members"],["NDTH","ndx_pct_above_200d","Nasdaq 100 current members"],["R2FI","r2k_pct_above_50d","Russell 2000-style proxy, not official index"],["R2TH","r2k_pct_above_200d","Russell 2000-style proxy, not official index"]] as const;
const validDate=(x:unknown):x is string=>typeof x==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x&&scheduledUsEquityCloseHourET(x)!==null;
const validValue=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0&&x<=100;
const label=(kind:string)=>"thetrading.tools · "+kind+" · calculated SMA breadth; not official ticker close";
export function parseIndexBreadth(raw:unknown,now:Date):BreadthSeries[]{
 const expected=expectedHomeEtfSession(now),input=raw as any;
 if(!expected||!Array.isArray(input?.data)||input.data.length>15000)return [];
 const rows=new Map<string,any>(),duplicates=new Set<string>();
 for(const r of input.data){if(!validDate(r?.date)||r.date>expected)continue;if(rows.has(r.date))duplicates.add(r.date);else rows.set(r.date,r);}
 const days=[...rows.keys()].sort().slice(-22);
 return BREADTH_FIELDS.flatMap(([symbol,field,kind])=>{
  const points=days.flatMap(date=>!duplicates.has(date)&&validValue(rows.get(date)?.[field])?[{date,value:rows.get(date)[field]}]:[]);
  return points.length?[{symbol,sourceName:label(kind),sourceUrl:BREADTH_URL,points}]:[];
 });
}
export function readIndexBreadth(cache:unknown,now:Date):BreadthSeries[]{
 const expected=expectedHomeEtfSession(now);if(!expected)return [];
 const stored=(cache as any)?.indexBreadth?.series;if(!Array.isArray(stored))return [];
 return BREADTH_FIELDS.flatMap(([symbol,,kind])=>{
  const matches=stored.filter(x=>x?.symbol===symbol&&x.sourceUrl===BREADTH_URL&&x.sourceName===label(kind));if(matches.length!==1||!Array.isArray(matches[0].points))return [];
  const p=matches[0].points,dates=new Set<string>(),points:BreadthSeries["points"]=[];
  for(const x of p){if(!validDate(x?.date)||x.date>expected||!validValue(x?.value)||dates.has(x.date))return [];dates.add(x.date);(points as {date:string;value:number}[]).push({date:x.date,value:x.value});}
  return points.length?[{symbol,sourceUrl:BREADTH_URL,sourceName:label(kind),points:[...points].sort((a,b)=>a.date.localeCompare(b.date)).slice(-22)}]:[];
 });
}
export async function collectIndexBreadth(cache:any,transport:typeof fetch,now:Date){
 const expected=expectedHomeEtfSession(now),prior=readIndexBreadth(cache,now),last=cache?.indexBreadth?.attemptAt;
 const age=+now-Date.parse(last??"");
 if(!expected)return {cache,status:"SESSION_UNAVAILABLE"};
 if(prior.length===BREADTH_FIELDS.length&&prior.every(s=>s.points.at(-1)?.date===expected))return {cache,status:"CURRENT"};
 if(cache?.indexBreadth?.attemptSession===expected&&age>=0&&age<2*3600000)return {cache,status:"COOLDOWN"};
 let series=prior,status="UNAVAILABLE";
 try{
  const r=await transport(BREADTH_URL,{headers:{accept:"application/json","user-agent":"Pareto-Private-Research/1.0"},redirect:"error",signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error("HTTP unavailable");
  const body=await r.text();if(body.length>6_000_000)throw Error("Source size");
  const fresh=parseIndexBreadth(JSON.parse(body),now);
  if(fresh.length){
   // Replace whole same-provider series only; never mix providers or regress dates.
   series=BREADTH_FIELDS.flatMap(([symbol])=>{const a=prior.find(x=>x.symbol===symbol),b=fresh.find(x=>x.symbol===symbol);const chosen=b&&(!a||b.points.at(-1)!.date>=a.points.at(-1)!.date)?b:a;return chosen?[chosen]:[];});
   status=series.length===BREADTH_FIELDS.length&&series.every(s=>s.points.at(-1)?.date===expected)?"CURRENT":"PARTIAL";
  }
 }catch{}
 const next={...cache,indexBreadth:{version:1,attemptAt:now.toISOString(),attemptSession:expected,status,series}};
 if(Buffer.byteLength(JSON.stringify(next))>7000000)return {cache,status:"CACHE_CAPACITY"};
 return {cache:next,status};
}
export function mergeIndexBreadthRadar<T extends ReturnType<typeof buildDivergenceRadar>>(radar:T,cache:unknown,now:Date):T{
 const series=readIndexBreadth(cache,now);if(!series.length)return radar;
 const fresh=buildDivergenceRadar([],series,now),ids=new Set(series.map(x=>"breadth-"+x.symbol));
 const checks=radar.checks.map(c=>ids.has(c.id)?fresh.checks.find(f=>f.id===c.id)??c:c);
 const leads=[...radar.leads.filter(l=>!ids.has(l.id)),...fresh.leads.filter(l=>ids.has(l.id))].sort((a,b)=>b.score-a.score).slice(0,20);
 const missing=radar.coverage.missing.filter(m=>![...ids].some(id=>m.startsWith(id.slice(8)+" —")));
 missing.push(...fresh.coverage.missing.filter(m=>[...ids].some(id=>m.startsWith(id.slice(8)+" —"))));
 const eligible=radar.coverage.eligible+checks.filter(c=>ids.has(c.id)&&c.historyAvailable&&!radar.checks.find(old=>old.id===c.id)?.historyAvailable).length;
 return {...radar,checks,leads,coverage:{...radar.coverage,eligible,missing}};
}
