import {priceStructure} from "./price-structure.ts";
import {calculateEmaBand,EMA_PERIODS,EMA_WIDTHS} from "./ema-sd-levels.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "./bluebelly-us-equity-trading-calendar.ts";
import {parseTwelveHistory} from "../collectors/twelve-data-history.ts";
import type {History,HistorySymbol} from "../collectors/us-etf-history.ts";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {projectCloseBridge} from "./close-bridge.ts";
import {analyzeHistory} from "./history-analytics.ts";
import {equityMomentum} from "./stoch-rsi.ts";
import {technicalChanges} from "./technical-changes.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
// Scanner-only numerical sensitivity check. Does not modify READY, events or Quant.
export function scannerConvergence(closes:readonly number[],period:number,width:number,mark:number){
 const n=closes.length,full=calculateEmaBand(closes,period,width);
 if(!full||!Number.isFinite(mark)||mark<=0||closes.some(v=>!Number.isFinite(v)||v<=0)||n<3*period)return {state:"LIMITED_HISTORY",deltaPct:null,nearBoundary:false};
 // With a strict-length reference compare a 3N suffix; otherwise use a more
 // demanding 2N suffix as a seed stress test, not external chart parity.
 const comparison=calculateEmaBand(closes.slice(-(n>=5*period?3:2)*period),period,width);
 if(!comparison)return {state:"LIMITED_HISTORY",deltaPct:null,nearBoundary:false};
 const delta=Math.abs(full.ema-comparison.ema),half=width*full.sd;
 const stable=delta<=Math.min(full.ema*.001,half*.1);
 const nearBoundary=Math.min(Math.abs(mark-full.lower),Math.abs(mark-full.upper),Math.abs(mark-full.ema))<=Math.max(delta,full.ema*.0001);
 return {state:stable?"STABLE":"SEED_SENSITIVE",deltaPct:Math.round(delta/full.ema*1000000)/10000,nearBoundary};
}
// Developing W/M use the latest completed daily mark, not an intraday quote.
export function developingPeriodBands(bars:readonly {time:number;close:number}[],session:string){
 const out:{frame:"W"|"M";period:number;ema:number;lower:number;upper:number;warmup:"READY"|"SHORT_WARMUP";sampleCount:number;requiredReadySamples:number;anchorDay:string;state:"DEVELOPING_FROM_DAILY_CLOSE"}[]=[];
 if(!bars.length||new Date(bars.at(-1)!.time*1000).toISOString().slice(0,10)!==session)return out;
 for(const frame of ["W","M"] as const){
  const values=new Map<string,number>();
  for(const b of bars){
   const d=new Date(b.time*1000);
   if(frame==="W")d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));
   values.set(d.toISOString().slice(0,frame==="W"?10:7),b.close);
  }
  const closes=[...values.values()];
  for(const [i,period] of EMA_PERIODS.entries()){
   const b=calculateEmaBand(closes,period,EMA_WIDTHS[i]);
   if(b&&b.lower>0)out.push({frame,period,ema:b.ema,lower:b.lower,upper:b.upper,warmup:b.status,sampleCount:closes.length,requiredReadySamples:5*period,anchorDay:session,state:"DEVELOPING_FROM_DAILY_CLOSE"});
  }
 }
 return out;
}
// Extended close-only higher-period context. Never used by frozen Quant or signal paths.
const periodDay=(s:string,f:"W"|"M")=>{const d=new Date(s+"T00:00:00Z");if(!Number.isFinite(+d))return "";if(f==="M")d.setUTCDate(1);else d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);};
const shiftPeriod=(s:string,f:"W"|"M",n:number)=>{const d=new Date(s+"T00:00:00Z");if(f==="M")d.setUTCMonth(d.getUTCMonth()+n);else d.setUTCDate(d.getUTCDate()+7*n);return d.toISOString().slice(0,10);};
function finalPeriodSession(key:string,f:"W"|"M"){let t=Date.parse(shiftPeriod(key,f,1))-86400000;for(;t>=Date.parse(key);t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028")return null;if(scheduledUsEquityCloseHourET(d)!==null)return d;}return null;}
export function extendedPeriodBands(raw:any,h:History,session:string,now:Date,technicalClose:number|null=null){
 const f=raw?.interval==="1week"?"W":raw?.interval==="1month"?"M":null;
 const empty={confirmed:[],developing:[],sampleCount:0,anchorDay:null};
 if(!f||raw?.version!==1||raw.provider!=="Twelve Data"||!(raw.provenance==="CONNECTOR_PERIOD_CLOSE_PLUS_REFERENCE"||f==="W"&&raw.provenance==="DIRECT_WEEKLY_EXPLICIT_ADJUST"&&raw.adjustmentRequested==="splits")||raw.symbol!==h.symbol||h.source!=="twelve-data"||!Number.isFinite(Date.parse(raw.retrievedAt))||Date.parse(raw.retrievedAt)>+now||!Array.isArray(raw.rows)||raw.rows.length<20||raw.rows.length>1005)return empty;
 const current=periodDay(session,f);if(!current)return empty;const expected=shiftPeriod(current,f,-1);
 const source:{day:string;close:number}[]=[];
 for(const r of raw.rows){if(!Array.isArray(r)||r.length!==2||typeof r[0]!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r[0])||periodDay(r[0],f)!==r[0]||r[0]>=current||!Number.isFinite(r[1])||r[1]<=0||source.length&&shiftPeriod(source.at(-1)!.day,f,1)!==r[0])return empty;source.push({day:r[0],close:r[1]});}
 const daily=new Map<string,{day:string;close:number}>();
 for(const b of h.bars){const d=new Date(b.time*1000).toISOString().slice(0,10),k=periodDay(d,f);if(k<current)daily.set(k,{day:d,close:b.close});}
 const complete=(k:string)=>{const d=daily.get(k),end=finalPeriodSession(k,f);return d&&end&&d.day===end?d:null;};
 // Match three independently derived completed period closes before joining.
 if(!source.slice(-3).every(r=>{const d=complete(r.day);return d&&Math.abs(d.close-r.close)/r.close<=0.0001;}))return empty;
 const rows=[...source];let k=rows.at(-1)!.day;
 // Extend older seeds with same-symbol confirmed daily period ends, not grouped bridges.
 for(let count=0;k<expected&&count<64;count++){k=shiftPeriod(k,f,1);const d=complete(k);if(!d)return empty;rows.push({day:k,close:d.close});}
 if(k!==expected)return empty;
 const anchor=finalPeriodSession(expected,f);if(!anchor)return empty;
 const closes=rows.map(x=>x.close);
 const make=(values:number[],developing:boolean)=>EMA_PERIODS.flatMap((period,i)=>{const b=calculateEmaBand(values,period,EMA_WIDTHS[i]);return b&&b.lower>0?[{frame:f,period,ema:b.ema,lower:b.lower,upper:b.upper,warmup:b.status,sampleCount:values.length,requiredReadySamples:5*period,anchorDay:developing?session:anchor,source:"EXTENDED_PROVIDER_PERIOD_CLOSE",state:developing?"DEVELOPING_FROM_DAILY_CLOSE":"COMPLETED_PERIOD_CONTEXT",...(f==="W"&&!developing?{scanner:scannerConvergence(values,period,EMA_WIDTHS[i],technicalClose??values.at(-1)!)}:{})}]:[];});
 return {confirmed:make(closes,false),developing:typeof technicalClose==="number"&&Number.isFinite(technicalClose)&&technicalClose>0?make([...closes,technicalClose],true):[],sampleCount:closes.length,anchorDay:anchor};
}
const positive=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>0;
/** Read-only, bounded 113-symbol projection. Never write projected bars or
 * admit them to native research, retest, hold or frozen Quant paths. */
export function dailyUniverse(history:Record<string,unknown>,bulk:any,now:Date,periodHistory:any={}){
 const session=expectedHomeEtfSession(now),changes:any[]=[];
 const rows=BULK_SYMBOLS.map(symbol=>{
  const g=bulk?.session===session&&Array.isArray(bulk.rows)?bulk.rows.find((r:any)=>r.symbol===symbol&&r.session===session&&r.status==="COMPLETED_CLOSE"&&positive(r.close)):null;
  const close=g?.close??null;
  const unavailable={symbol,close,technicalClose:null,session,basis:"UNAVAILABLE",baselineSession:null,historySession:null,reason:"NO_VALID_HISTORY_OR_BRIDGE",priceStructure:null as ReturnType<typeof priceStructure>,bands:[],higherBands:[],developingBands:[],extendedHigherBands:[],extendedDevelopingBands:[],stochRsiD:null,dailyStochRsi:null,weeklyStochRsi:null};
  try{
   let h=parseTwelveHistory(symbol as HistorySymbol,history[symbol],now),basis="NATIVE_HISTORY",baselineSession=h.asOf;
   const nativeHistory=h,rawHistory=history[symbol] as any;
   if(h.status!=="CURRENT"){
    const bridge=projectCloseBridge(h,bulk,now);
    if(!bridge||!g)return {...unavailable,historySession:baselineSession,reason:"STALE_OR_UNMATCHED_BRIDGE"};
    const fresh=g.bridgeCloses.filter((p:{date:string;close:number})=>p.date>h.asOf).sort((a:{date:string},b:{date:string})=>a.date.localeCompare(b.date));
    if(fresh.length!==bridge.technical.appendedSessions)return unavailable;
    h={...h,bars:[...h.bars,...fresh.map((p:{date:string;close:number})=>({time:Date.parse(p.date+"T00:00:00Z")/1000,close:p.close}))],asOf:bridge.session,status:"CURRENT",missingRecentSessions:[]} as History;
    basis="PROVISIONAL_CLOSE_BRIDGE";
   }
   const a=analyzeHistory(h,now);if(!a.scan||h.asOf!==session)return {...unavailable,historySession:baselineSession,reason:"SESSION_OR_CALENDAR_NOT_VERIFIED"};
   const bands=a.scan.observations.filter(o=>o.frame==="D");
   if(!bands.length)return {...unavailable,historySession:baselineSession,reason:"INSUFFICIENT_DAILY_BARS"};
   const allMomentum=equityMomentum(h,now),momentum=allMomentum.filter(m=>m.frame==="D"),daily=momentum[0],weekly=allMomentum.find(m=>m.frame==="W"),technicalClose=h.bars.at(-1)!.close;
   const dailyStochRsi=daily?.status==="INDICATIVE"&&daily.asOf===session&&typeof daily.d==="number"&&Number.isFinite(daily.d)&&daily.d>=0&&daily.d<=100?{frame:daily.frame,status:daily.status,asOf:daily.asOf,k:daily.k,d:daily.d,deltaK:daily.deltaK,deltaD:daily.deltaD,zone:daily.zone,cross:daily.cross,zoneChange:daily.zoneChange,sampleCount:daily.sampleCount}:null;
   const weeklyCloses=new Map<string,number>();const currentWeek=periodDay(session!,"W");for(const x of h.bars){const day=new Date(x.time*1000).toISOString().slice(0,10),week=periodDay(day,"W");if(week<currentWeek)weeklyCloses.set(week,x.close);}
   const dailyCloses=h.bars.map(x=>x.close);
   const compact=(b:typeof bands[number])=>({frame:b.frame,period:b.period,ema:b.ema,lower:b.lower,upper:b.upper,band:b.band,warmup:b.warmup,anchorDay:b.anchorDay,sampleCount:b.sampleCount,requiredReadySamples:b.requiredReadySamples,...(b.frame==="D"||b.frame==="W"?{scanner:scannerConvergence(b.frame==="D"?dailyCloses:[...weeklyCloses.values()],b.period,b.multiplier,technicalClose)}:{})});
   // W/M are prior completed-period anchors tested by the current daily close.
   // No partial-week/month candle, synthetic OHLC or projected retest/hold.
   const higherBands=a.scan.observations.filter(b=>b.frame!=="D"&&b.asOf===session&&b.anchorDay<session).map(compact);
   const extension=["1week","1month"].flatMap(frame=>{const r=periodHistory?.[symbol]?.[frame];return r?.mic===rawHistory?.payload?.meta?.mic_code?[extendedPeriodBands(r,nativeHistory,session,now,technicalClose)]:[];});
   const result=technicalChanges([{symbol,price:technicalClose,status:"INDICATIVE",sourceUrl:h.sourceUrl,scan:{...a.scan,observations:a.scan.observations.filter(b=>b.frame==="D"||b.frame==="W")},momentum:allMomentum.filter(m=>m.frame==="D"||m.frame==="W")}],[],now);
   for(const e of result.items)if(["1D","1W","1D vs 1W","1D / 1W"].includes(e.frame)&&(basis==="NATIVE_HISTORY"||e.kind!=="HOLD")){
    changes.push({...e,basis,...(basis==="PROVISIONAL_CLOSE_BRIDGE"?{id:"PROVISIONAL|"+e.id,source:bulk.sourceUrl??"https://massive.com/docs/rest/stocks/aggregates/daily-market-summary",baselineSource:h.sourceUrl,baselineSession}:{} )});
   }
   return {symbol,close,technicalClose,session,basis,baselineSession,historySession:baselineSession,reason:bands.some(b=>b.warmup==="READY")?"AVAILABLE":"SHORT_WARMUP",priceStructure:basis==="NATIVE_HISTORY"?priceStructure(nativeHistory,now):null,bands:bands.map(compact),higherBands,developingBands:developingPeriodBands(h.bars,session),extendedHigherBands:extension.flatMap(x=>x.confirmed),extendedDevelopingBands:extension.flatMap(x=>x.developing),stochRsiD:dailyStochRsi?.d??null,dailyStochRsi,weeklyStochRsi:weekly?.status==="INDICATIVE"?{d:weekly.d,asOf:weekly.asOf}:null};
  }catch{return unavailable;}
 });
 const hasReady=(r:typeof rows[number])=>r.bands.some(b=>b.warmup==="READY");
 const native=rows.filter(r=>r.basis==="NATIVE_HISTORY"&&hasReady(r)),projected=rows.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE"&&hasReady(r));
 const frameCoverage=Object.fromEntries((["D","W","M"] as const).map(frame=>[frame,Object.fromEntries([20,50,100,200].map(period=>{
  const ready=(r:typeof rows[number])=>(frame==="D"?r.bands:r.higherBands).some(b=>b.frame===frame&&b.period===period&&b.warmup==="READY");
  return [period,{native:native.filter(ready).length,provisional:projected.filter(ready).length,total:rows.length}];
 }))]));
 const measured=rows.filter(r=>r.dailyStochRsi!==null);
 const momentumCoverage={session,settings:"14/14/3/3",total:rows.length,native:measured.filter(r=>r.basis==="NATIVE_HISTORY").length,provisional:measured.filter(r=>r.basis==="PROVISIONAL_CLOSE_BRIDGE").length,unavailable:rows.length-measured.length,overbought:measured.filter(r=>r.dailyStochRsi?.zone==="OVERBOUGHT").length,oversold:measured.filter(r=>r.dailyStochRsi?.zone==="OVERSOLD").length,neutral:measured.filter(r=>r.dailyStochRsi?.zone==="MID").length,bullishCross:measured.filter(r=>r.dailyStochRsi?.cross==="BULLISH").length,bearishCross:measured.filter(r=>r.dailyStochRsi?.cross==="BEARISH").length,enteredOverbought:measured.filter(r=>r.dailyStochRsi?.zoneChange==="ENTERED_OVERBOUGHT").length,leftOverbought:measured.filter(r=>r.dailyStochRsi?.zoneChange==="LEFT_OVERBOUGHT").length,enteredOversold:measured.filter(r=>r.dailyStochRsi?.zoneChange==="ENTERED_OVERSOLD").length,leftOversold:measured.filter(r=>r.dailyStochRsi?.zoneChange==="LEFT_OVERSOLD").length};
 return {version:1,session,rows,frameCoverage,momentumCoverage,changes:changes.sort((a,b)=>b.priority-a.priority||a.id.localeCompare(b.id)),coverage:{shortWarmup:rows.filter(r=>r.basis!=="UNAVAILABLE"&&!hasReady(r)).length,total:rows.length,prices:rows.filter(r=>positive(r.close)).length,stored:rows.filter(r=>Object.hasOwn(history,r.symbol)).length,native:native.length,projected:projected.length,nativeAllFour:native.filter(r=>r.bands.length===4&&r.bands.every(b=>b.warmup==="READY")).length}};
}
