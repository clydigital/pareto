import {calculateEmaBand,EMA_PERIODS,EMA_WIDTHS} from "./ema-sd-levels.ts";
import {equityMomentum} from "./stoch-rsi.ts";
import {bulkSessions} from "../collectors/massive-bulk-market.ts";
import type {History} from "../collectors/us-etf-history.ts";
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
/** Research-only close projection. Does NOT modify or reconcile the provider history.
 * Matching recent raw/split-adjusted closes cannot prove adjustment parity.
 * Refuse an incomplete/ambiguous overlap, large jump or overlong projection. */
export function projectCloseBridge(h:History,bulk:any,now:Date){
 const sessions=bulkSessions(now,15),expected=sessions[0];
 if(h.source!=="twelve-data"||h.status!=="STALE"||!expected||h.expectedSession!==expected||bulk?.source!=="Massive grouped daily · unadjusted price"||bulk.session!==expected||!Array.isArray(bulk.rows)||!Array.isArray(bulk.bridgeSessions)||bulk.bridgeSessions.join("|")!==sessions.join("|"))return null;
 const gap=sessions.indexOf(h.asOf);if(gap<1||gap>7||h.bars.length<100||Date.parse(h.retrievedAt)>+now||!Number.isFinite(Date.parse(h.retrievedAt)))return null;
 const rows=bulk.rows.filter((r:any)=>r.symbol===h.symbol);if(rows.length!==1)return null;const r=rows[0];
 if(r.session!==expected||r.status!=="COMPLETED_CLOSE"||!positive(r.close)||!Array.isArray(r.bridgeCloses)||r.bridgeCloses.length>15)return null;
 const grouped=new Map<string,number>();for(const p of r.bridgeCloses){if(!sessions.includes(p?.date)||!positive(p.close)||grouped.has(p.date))return null;grouped.set(p.date,p.close);}
 if(grouped.get(expected)!==r.close)return null;
 const old=new Map(h.bars.map(b=>[day(b.time),b.close]));if(day(h.bars.at(-1)!.time)!==h.asOf)return null;
 // Require at least three adjacent, exactly dated overlaps (within tiny rounding tolerance).
 const overlap=sessions.slice(gap,gap+3);
 if(overlap.length!==3||overlap.some(d=>!positive(old.get(d))||!positive(grouped.get(d))||Math.abs(grouped.get(d)!/old.get(d)!-1)>0.0001))return null;
 const fresh=sessions.slice(0,gap).reverse();if(fresh.some(d=>!positive(grouped.get(d))))return null;
 let last=h.bars.at(-1)!.close;
 for(const d of fresh){const c=grouped.get(d)!;if(Math.abs(c/last-1)>=.15)return null;last=c;}
 const bars=[...h.bars,...fresh.map(d=>({time:Date.parse(d+"T00:00:00Z")/1000,close:grouped.get(d)!}))];
 const emaBands=Object.fromEntries(EMA_PERIODS.flatMap((n,i)=>{const b=calculateEmaBand(bars.map(x=>x.close),n,EMA_WIDTHS[i]);return b&&b.lower>0?[[n,{basis:b.ema,lower:b.lower,upper:b.upper,warmup:b.status,samples:bars.length}]]:[];}));
 const d=equityMomentum({...h,bars,status:"CURRENT",asOf:expected,missingRecentSessions:[]},now).find(x=>x.frame==="D");
 if(!Object.keys(emaBands).length)return null;
 return {symbol:h.symbol,price:r.close,session:expected,technical:{contractVersion:"pareto-close-bridge/1",asOf:expected,baselineSession:h.asOf,appendedSessions:gap,overlapSessions:3,emaBands,stochRsiD:d?.status==="INDICATIVE"?d.d:null,limitation:"Provisional close-only projection. Twelve Data baseline and Massive unadjusted closes; adjustment parity unverified. Excluded from native history, quant and retest signals."}};
}
