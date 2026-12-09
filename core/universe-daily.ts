import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {History,HistorySymbol} from "../collectors/us-etf-history.ts";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {calculateEmaBand,EMA_PERIODS,EMA_WIDTHS} from "./ema-sd-levels.ts";
import {projectCloseBridge} from "./close-bridge.ts";
import {analyzeHistory} from "./history-analytics.ts";
import {equityMomentum} from "./stoch-rsi.ts";
import {technicalChanges} from "./technical-changes.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
// Separate display-only developing higher-period marks derived from validated daily closes.
export function developingBands(bars:readonly {time:number;close:number}[],session:string){
 const day=(t:number)=>new Date(t*1000).toISOString().slice(0,10);
 if(!bars.length||day(bars.at(-1)!.time)!==session)return [];
 return (["W","M"] as const).flatMap(frame=>{
  const grouped=new Map<string,{time:number;close:number}>();
  for(const b of bars){const d=new Date(b.time*1000);if(frame==="W")d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));const key=d.toISOString().slice(0,frame==="W"?10:7);grouped.set(key,b);}
  const closes=[...grouped.values()].map(b=>b.close);
  return EMA_PERIODS.flatMap((period,i)=>{const b=calculateEmaBand(closes,period,EMA_WIDTHS[i]);return b?[{frame,period,ema:b.ema,lower:b.lower,upper:b.upper,warmup:b.status,anchorDay:session,sampleCount:closes.length,requiredReadySamples:5*period,basis:"DEVELOPING_COMPLETED_DAILY_MARK" as const}]:[];});
 });
}
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
/** Read-only, bounded 113-symbol projection. Never write projected bars or
 * admit them to native research, retest, hold or frozen Quant paths. */
export function dailyUniverse(history:Record<string,unknown>,bulk:any,now:Date){
 const session=expectedHomeEtfSession(now),changes:any[]=[];
 const rows=BULK_SYMBOLS.map(symbol=>{
  const g=bulk?.session===session&&Array.isArray(bulk.rows)?bulk.rows.find((r:any)=>r.symbol===symbol&&r.session===session&&r.status==="COMPLETED_CLOSE"&&positive(r.close)):null;
  const close=g?.close??null;
  const unavailable={symbol,close,technicalClose:null,session,basis:"UNAVAILABLE",baselineSession:null,lastGoodSession:null as string|null,reason:"NO_VALID_HISTORY",bands:[],higherBands:[],developingBands:[],stochRsiD:null,dailyStochRsi:null,weeklyStochRsi:null};
  try{
   let h=parseTwelveHistory(symbol as HistorySymbol,history[symbol],now),basis="NATIVE_HISTORY",baselineSession=h.asOf;
   if(h.status!=="CURRENT"){
    const bridge=projectCloseBridge(h,bulk,now);
    if(!bridge||!g)return {...unavailable,lastGoodSession:h.asOf,reason:"STALE_HISTORY_OR_UNVERIFIED_BRIDGE"};
    const fresh=g.bridgeCloses.filter((p:{date:string;close:number})=>p.date>h.asOf).sort((a:{date:string},b:{date:string})=>a.date.localeCompare(b.date));
    if(fresh.length!==bridge.technical.appendedSessions)return {...unavailable,lastGoodSession:h.asOf,reason:"BRIDGE_SESSION_MISMATCH"};
    h={...h,bars:[...h.bars,...fresh.map((p:{date:string;close:number})=>({time:Date.parse(p.date+"T00:00:00Z")/1000,close:p.close}))],asOf:bridge.session,status:"CURRENT",missingRecentSessions:[]} as History;
    basis="PROVISIONAL_CLOSE_BRIDGE";
   }
   const a=analyzeHistory(h,now);if(!a.scan||h.asOf!==session)return {...unavailable,lastGoodSession:h.asOf,reason:"UNVERIFIED_SESSION_COVERAGE"};
   const bands=a.scan.observations.filter(o=>o.frame==="D");
   if(!bands.length)return {...unavailable,lastGoodSession:h.asOf,reason:"INSUFFICIENT_HISTORY"};
   const allMomentum=equityMomentum(h,now),momentum=allMomentum.filter(m=>m.frame==="D"),daily=momentum[0],weekly=allMomentum.find(m=>m.frame==="W"),technicalClose=h.bars.at(-1)!.close;
   const dailyStochRsi=daily?.status==="INDICATIVE"&&daily.asOf===session&&typeof daily.d==="number"&&Number.isFinite(daily.d)&&daily.d>=0&&daily.d<=100?{frame:daily.frame,status:daily.status,asOf:daily.asOf,k:daily.k,d:daily.d,deltaK:daily.deltaK,deltaD:daily.deltaD,zone:daily.zone,cross:daily.cross,zoneChange:daily.zoneChange,sampleCount:daily.sampleCount}:null;
   const compact=(b:typeof bands[number])=>({frame:b.frame,period:b.period,ema:b.ema,lower:b.lower,upper:b.upper,band:b.band,warmup:b.warmup,anchorDay:b.anchorDay,sampleCount:b.sampleCount,requiredReadySamples:b.requiredReadySamples});
   // W/M are prior completed-period anchors tested by the current daily close.
   // No partial-week/month candle, synthetic OHLC or projected retest/hold.
   const higherBands=a.scan.observations.filter(b=>b.frame!=="D"&&b.asOf===session&&b.anchorDay<session).map(compact);
   const result=technicalChanges([{symbol,price:technicalClose,status:"INDICATIVE",sourceUrl:h.sourceUrl,scan:{...a.scan,observations:bands},momentum}],[],now);
   for(const e of result.items)if(e.frame==="1D"&&(basis==="NATIVE_HISTORY"||e.kind!=="HOLD")){
    changes.push({...e,basis,...(basis==="PROVISIONAL_CLOSE_BRIDGE"?{id:"PROVISIONAL|"+e.id,source:bulk.sourceUrl??"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",baselineSource:h.sourceUrl,baselineSession}:{} )});
   }
   return {symbol,close,technicalClose,session,basis,baselineSession,lastGoodSession:baselineSession,reason:bands.some(b=>b.warmup==="READY")?"CURRENT_TECHNICAL_CONTEXT":"SHORT_WARMUP_ONLY",bands:bands.map(compact),higherBands,developingBands:developingBands(h.bars,session),stochRsiD:dailyStochRsi?.d??null,dailyStochRsi,weeklyStochRsi:weekly?.status==="INDICATIVE"?{d:weekly.d,asOf:weekly.asOf}:null};
  }catch{return unavailable;}
 });
 const native=rows.filter(r=>r.basis==="NATIVE_HISTORY"),projected=rows.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE");
 const readyDaily=(r:typeof rows[number])=>r.bands.some(b=>b.warmup==="READY");
 const frameCoverage=Object.fromEntries((["D","W","M"] as const).map(frame=>[frame,Object.fromEntries([20,50,100,200].map(period=>{
  const ready=(r:typeof rows[number])=>(frame==="D"?r.bands:r.higherBands).some(b=>b.frame===frame&&b.period===period&&b.warmup==="READY");
  return [period,{native:native.filter(ready).length,provisional:projected.filter(ready).length,total:rows.length}];
 }))]));
 const measured=rows.filter(r=>r.dailyStochRsi!==null);
 const momentumCoverage={session,settings:"14/14/3/3",total:rows.length,native:measured.filter(r=>r.basis==="NATIVE_HISTORY").length,provisional:measured.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE").length,unavailable:rows.length-measured.length,overbought:measured.filter(r=>r.dailyStochRsi?.zone==="OVERBOUGHT").length,oversold:measured.filter(r=>r.dailyStochRsi?.zone==="OVERSOLD").length,neutral:measured.filter(r=>r.dailyStochRsi?.zone==="MID").length,bullishCross:measured.filter(r=>r.dailyStochRsi?.cross==="BULLISH").length,bearishCross:measured.filter(r=>r.dailyStochRsi?.cross==="BEARISH").length,enteredOverbought:measured.filter(r=>r.dailyStochRsi?.zoneChange==="ENTERED_OVERBOUGHT").length,leftOverbought:measured.filter(r=>r.dailyStochRsi?.zoneChange==="LEFT_OVERBOUGHT").length,enteredOversold:measured.filter(r=>r.dailyStochRsi?.zoneChange==="ENTERED_OVERSOLD").length,leftOversold:measured.filter(r=>r.dailyStochRsi?.zoneChange==="LEFT_OVERSOLD").length};
 return {version:1,session,rows,frameCoverage,momentumCoverage,changes:changes.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id)),coverage:{total:rows.length,prices:rows.filter(r=>positive(r.close)).length,stored:rows.filter(r=>Object.hasOwn(history,r.symbol)).length,native:native.filter(readyDaily).length,projected:projected.filter(readyDaily).length,nativeNumeric:native.length,projectedNumeric:projected.length,nativeAllFour:native.filter(r=>r.bands.length===4&&r.bands.every(b=>b.warmup==="READY")).length}};
}
