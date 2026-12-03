import type {EquityEmaScan} from "./bluebelly-equity-ema.ts";
import type {Momentum} from "./stoch-rsi.ts";
import type {FourHRead} from "./bluebelly-4h-levels.ts";
import {expectedHomeEtfSession} from "./bluebelly-home-etf-history.ts";
export type ChangeKind="BAND_BREAK"|"BAND_REENTRY"|"HOLD"|"EMA_CROSS"|"ZONE_EXIT"|"ZONE_ENTRY"|"STOCH_CROSS"|"MOMENTUM_SHIFT"|"TIMEFRAME_CONFLICT";
export type TechnicalChange={id:string;symbol:string;frame:string;kind:ChangeKind;direction:"UP"|"DOWN"|"MIXED";asOf:string;title:string;detail:string;priority:number;source:string;status:"INDICATIVE"};
type Row={symbol:string;scan:EquityEmaScan|null;momentum:Momentum[];sourceUrl:string|null;price:number|null;status:string};
const priorities:Record<ChangeKind,number>={BAND_BREAK:90,BAND_REENTRY:85,HOLD:80,ZONE_EXIT:75,EMA_CROSS:70,STOCH_CROSS:65,TIMEFRAME_CONFLICT:60,ZONE_ENTRY:55,MOMENTUM_SHIFT:40};
const fmt=(n:number)=>n.toFixed(2);
const signed=(n:number)=>(n>0?"+":"")+fmt(n);
const validDate=(s:string|null,now:Date)=>!!s&&Number.isFinite(Date.parse(s))&&Date.parse(s)<=+now;
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
export const MOMENTUM_SHIFT_POINTS=10;
/** A deterministic attention queue, not probabilities, trend forecasts or trade signals. */
export function technicalChanges(rows:readonly Row[],fourHour:readonly FourHRead[],now:Date){
 const expected=expectedHomeEtfSession(now),events=new Map<string,TechnicalChange>();
 const coverage={ema:0,dailyMomentum:0,weeklyMomentum:0,fourHour:0};
 function add(e:Omit<TechnicalChange,"id"|"priority"|"status">,suffix=""){
 const id=[e.symbol,e.frame,e.kind,e.asOf,suffix].join("|");
 events.set(id,{...e,id,priority:priorities[e.kind],status:"INDICATIVE"});
 }
 for(const r of rows){
 if(r.status!=="INDICATIVE"||!expected||!r.sourceUrl)continue;
 const scan=r.scan;
 if(scan?.asOf===expected&&scan.recentSessionQuality?.status==="VERIFIED"){
 if(scan.observations.some(o=>o.warmup==="READY"))coverage.ema++;
 for(const o of scan.observations){
 if(o.warmup!=="READY"||o.asOf!==expected||!finite(r.price)||!finite(o.ema)||!finite(o.upper)||!finite(o.lower))continue;
 // The legacy W/M bands are higher-timeframe anchors tested by daily closes.
 // Do not label a daily crossing as a completed W/M candle crossing.
 const frame=o.frame==="D"?"1D":o.frame==="W"?"1D vs 1W":"1D vs 1M";
 const prefix=o.period+" "+(o.frame==="D"?"daily":o.frame==="W"?"weekly":"monthly")+" EMA";
 const w=o.windows["1"];
 if(w&&o.priorBand!==undefined){
 const boundary=o.band==="above_upper"&&o.priorBand!=="above_upper"&&w.upperCross==="up"?"upper":o.band==="below_lower"&&o.priorBand!=="below_lower"&&w.lowerCross==="down"?"lower":null;
 const reentry=o.band==="inside"&&(o.priorBand==="below_lower"&&w.lowerCross==="up"?"lower":o.priorBand==="above_upper"&&w.upperCross==="down"?"upper":null);
 if(boundary||reentry){
 const b=boundary||reentry as "upper"|"lower",direction=boundary?(b==="upper"?"UP":"DOWN"):(b==="lower"?"UP":"DOWN");
 add({symbol:r.symbol,frame,kind:boundary?"BAND_BREAK":"BAND_REENTRY",direction,asOf:o.asOf,title:prefix+(boundary?" outer band break":" band re-entry"),detail:"Close "+fmt(r.price)+" · "+b+" band "+fmt(o[b])+" · "+(o.priorBand??"").replaceAll("_"," ")+" → "+o.band.replaceAll("_"," "),source:r.sourceUrl},String(o.period));
 }else if(w.emaCross==="up"||w.emaCross==="down")add({symbol:r.symbol,frame,kind:"EMA_CROSS",direction:w.emaCross==="up"?"UP":"DOWN",asOf:o.asOf,title:prefix+" centreline cross",detail:"Close "+fmt(r.price)+" · EMA "+fmt(o.ema),source:r.sourceUrl},String(o.period));
 }
 // Exactly the third close marks a newly established hold; do not re-alert every day.
 for(const hold of o.closeHolds??[])if(hold.status==="HOLD_CONFIRMED"&&hold.consecutiveCloses===3)add({symbol:r.symbol,frame,kind:"HOLD",direction:hold.direction==="up"?"UP":"DOWN",asOf:o.asOf,title:prefix+" three-close hold",detail:hold.boundary+" boundary · crossed "+hold.crossedOn+" · three daily closes beyond level",source:r.sourceUrl},o.period+"|"+hold.boundary);
 }
 }
 const ms=r.momentum.filter(m=>m.status==="INDICATIVE"&&validDate(m.asOf,now)&&finite(m.k)&&finite(m.d)&&finite(m.deltaD)&&finite(m.deltaK)&&(m.frame==="D"?m.asOf===expected:m.asOf!<=expected&&Date.parse(expected)-Date.parse(m.asOf!)<=7*86400000));
 for(const m of ms){
 if(m.frame==="D")coverage.dailyMomentum++;else coverage.weeklyMomentum++;
 const frame=m.frame==="D"?"1D":"1W",d=m.d!,k=m.k!,delta=m.deltaD!,old=d-delta;
 const detail="D "+fmt(old)+" → "+fmt(d)+" ("+signed(delta)+" pts) · K "+fmt(k)+" ("+signed(m.deltaK!)+" pts)";
 let zoneEvent=false;
 for(const z of [{test:old<=20&&d>20,kind:"ZONE_EXIT",direction:"UP",title:"Exited oversold"},{test:old>=80&&d<80,kind:"ZONE_EXIT",direction:"DOWN",title:"Exited overbought"},{test:old>20&&d<=20,kind:"ZONE_ENTRY",direction:"DOWN",title:"Entered oversold"},{test:old<80&&d>=80,kind:"ZONE_ENTRY",direction:"UP",title:"Entered overbought"}] as const)if(z.test){zoneEvent=true;add({symbol:r.symbol,frame,kind:z.kind,direction:z.direction,asOf:m.asOf!,title:"Stoch RSI · "+z.title,detail,source:r.sourceUrl},z.title);}
 const cross=m.cross==="BULLISH"||m.cross==="BEARISH";
 if(cross)add({symbol:r.symbol,frame,kind:"STOCH_CROSS",direction:m.cross==="BULLISH"?"UP":"DOWN",asOf:m.asOf!,title:"Stoch RSI · "+m.cross.toLowerCase()+" K/D cross",detail,source:r.sourceUrl});
 if(!zoneEvent&&!cross&&Math.abs(delta)>=MOMENTUM_SHIFT_POINTS)add({symbol:r.symbol,frame,kind:"MOMENTUM_SHIFT",direction:delta>0?"UP":"DOWN",asOf:m.asOf!,title:"Stoch RSI · D-line shift",detail,source:r.sourceUrl});
 }
 const d=ms.find(m=>m.frame==="D"),w=ms.find(m=>m.frame==="W");
 if(d&&w&&Math.abs(d.deltaD!)>=5&&Math.abs(w.deltaD!)>=5&&Math.sign(d.deltaD!)!==Math.sign(w.deltaD!))add({symbol:r.symbol,frame:"1D / 1W",kind:"TIMEFRAME_CONFLICT",direction:"MIXED",asOf:d.asOf!,title:"Daily/weekly momentum disagreement",detail:"Daily D "+signed(d.deltaD!)+" pts ("+d.asOf+") · weekly D "+signed(w.deltaD!)+" pts ("+w.asOf+")",source:r.sourceUrl});
 }
 for(const q of fourHour){
 if(q.status!=="INDICATIVE"||!validDate(q.asOf,now)||q.gapCount!==0)continue;
 if(q.bands.some(b=>b.status==="READY"))coverage.fourHour++;
 for(const e of q.events){
 if(e.asOf!==q.asOf||!finite(e.level)||!finite(e.distancePct)||!q.bands.some(b=>b.period===e.period&&b.status==="READY")||e.kind==="APPROACH")continue;
 const kind:ChangeKind=e.kind==="HOLD"?"HOLD":e.boundary==="ema"?"EMA_CROSS":(e.boundary==="upper"&&e.direction==="up"||e.boundary==="lower"&&e.direction==="down")?"BAND_BREAK":"BAND_REENTRY";
 add({symbol:q.symbol,frame:"4H",kind,direction:e.direction==="up"?"UP":"DOWN",asOf:e.asOf,title:e.period+" EMA · "+e.boundary+" "+(e.kind==="HOLD"?"three-window hold":"cross"),detail:"Level "+fmt(e.level)+" · distance "+signed(e.distancePct)+"% · "+(q.symbol.includes("/")?"UTC elapsed window, venue alignment unverified":"US regular-session window"),source:"https://twelvedata.com/docs#time-series"},e.period+"|"+e.boundary);
 }
 }
 const items=[...events.values()].sort((a,b)=>b.priority-a.priority||Date.parse(b.asOf)-Date.parse(a.asOf)||a.id.localeCompare(b.id));
 return {items,coverage,expectedSession:expected,method:"RULE_BASED_ATTENTION_V1",status:Object.values(coverage).some(n=>n>0)?"INDICATIVE":"UNAVAILABLE"};
}
