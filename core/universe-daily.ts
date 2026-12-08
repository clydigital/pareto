import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {History,HistorySymbol} from "../collectors/us-etf-history.ts";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {projectCloseBridge} from "./close-bridge.ts";
import {analyzeHistory} from "./history-analytics.ts";
import {equityMomentum} from "./stoch-rsi.ts";
import {technicalChanges} from "./technical-changes.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
/** Read-only, bounded 113-symbol projection. Never write projected bars or
 * admit them to native research, retest, hold or frozen Quant paths. */
export function dailyUniverse(history:Record<string,unknown>,bulk:any,now:Date){
 const session=expectedHomeEtfSession(now),changes:any[]=[];
 const rows=BULK_SYMBOLS.map(symbol=>{
  const g=bulk?.session===session&&Array.isArray(bulk.rows)?bulk.rows.find((r:any)=>r.symbol===symbol&&r.session===session&&r.status==="COMPLETED_CLOSE"&&positive(r.close)):null;
  const close=g?.close??null;
  const unavailable={symbol,close,technicalClose:null,session,basis:"UNAVAILABLE",baselineSession:null,bands:[],stochRsiD:null};
  try{
   let h=parseTwelveHistory(symbol as HistorySymbol,history[symbol],now),basis="NATIVE_HISTORY",baselineSession=h.asOf;
   if(h.status!=="CURRENT"){
    const bridge=projectCloseBridge(h,bulk,now);
    if(!bridge||!g)return unavailable;
    const fresh=g.bridgeCloses.filter((p:{date:string;close:number})=>p.date>h.asOf).sort((a:{date:string},b:{date:string})=>a.date.localeCompare(b.date));
    if(fresh.length!==bridge.technical.appendedSessions)return unavailable;
    h={...h,bars:[...h.bars,...fresh.map((p:{date:string;close:number})=>({time:Date.parse(p.date+"T00:00:00Z")/1000,close:p.close}))],asOf:bridge.session,status:"CURRENT",missingRecentSessions:[]} as History;
    basis="PROVISIONAL_CLOSE_BRIDGE";
   }
   const a=analyzeHistory(h,now);if(!a.scan||h.asOf!==session)return unavailable;
   const bands=a.scan.observations.filter(o=>o.frame==="D");
   if(!bands.some(b=>b.warmup==="READY"))return unavailable;
   const momentum=equityMomentum(h,now).filter(m=>m.frame==="D"),technicalClose=h.bars.at(-1)!.close;
   const result=technicalChanges([{symbol,price:technicalClose,status:"INDICATIVE",sourceUrl:h.sourceUrl,scan:{...a.scan,observations:bands},momentum}],[],now);
   for(const e of result.items)if(e.frame==="1D"&&(basis==="NATIVE_HISTORY"||e.kind!=="HOLD")){
    changes.push({...e,basis,...(basis==="PROVISIONAL_CLOSE_BRIDGE"?{id:"PROVISIONAL|"+e.id,source:bulk.sourceUrl??"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",baselineSource:h.sourceUrl,baselineSession}:{} )});
   }
   return {symbol,close,technicalClose,session,basis,baselineSession,bands:bands.map(b=>({period:b.period,ema:b.ema,lower:b.lower,upper:b.upper,band:b.band,warmup:b.warmup})),stochRsiD:momentum[0]?.status==="INDICATIVE"?momentum[0].d:null};
  }catch{return unavailable;}
 });
 const native=rows.filter(r=>r.basis==="NATIVE_HISTORY"),projected=rows.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE");
 return {version:1,session,rows,changes:changes.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id)),coverage:{total:rows.length,prices:rows.filter(r=>positive(r.close)).length,stored:rows.filter(r=>Object.hasOwn(history,r.symbol)).length,native:native.length,projected:projected.length,nativeAllFour:native.filter(r=>r.bands.length===4&&r.bands.every(b=>b.warmup==="READY")).length}};
}
