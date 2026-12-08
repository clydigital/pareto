import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
import {calculateTechnicalLevels,type Frame} from "../core/ema-sd-levels.ts";
import {scanEquityEma} from "../core/bluebelly-equity-ema.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const n=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
const allowed=new Set(BULK_SYMBOLS.map(s=>s+".US"));
const parseClock=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(x)&&Number.isFinite(Date.parse(x))?Date.parse(x):NaN;
// Research-only fallback using actual connector response and caller's exact
// request metadata. No REST credentials, no Twelve Data payload masquerade,
// no public distribution, no mixed-source history or automatic admission.
export function reviewLongbridgeHistory(raw:unknown,request:{symbol:string;period:"day"|"week"|"month";forwardAdjust:true;tradeSessions:"intraday";retrievedAt:string},now:Date){
 const rt=parseClock(request.retrievedAt);
 if(!allowed.has(request.symbol)||request.forwardAdjust!==true||request.tradeSessions!=="intraday"||!["day","week","month"].includes(request.period)||!Number.isFinite(rt)||rt>+now||!Array.isArray(raw)||!raw.length||raw.length>1000)throw Error("Unqualified connector request");
 const expected=expectedHomeEtfSession(now);if(!expected)throw Error("No qualified exchange session");
 const seen=new Set<string>();const rows=raw.map(x=>{const r=obj(x),t=parseClock(r.timestamp),d=String(r.timestamp??"").slice(0,10);
 if(!Number.isFinite(t)||t>rt||!/^20\d{2}-\d{2}-\d{2}$/.test(d)||new Date(d+"T00:00:00Z").toISOString().slice(0,10)!==d||seen.has(d)||r.trade_session!=="Intraday"||r.adjust!=="forward")throw Error("Invalid connector candle");
 seen.add(d);const open=n(r.open),high=n(r.high),low=n(r.low),close=n(r.close);
 if(![open,high,low,close].every(Number.isFinite)||Math.min(open,high,low,close)<=0||low>Math.min(open,close)||high<Math.max(open,close))throw Error("Invalid OHLC");
 return {day:d,close,high,low,open};
 }).sort((a,b)=>a.day.localeCompare(b.day));
 const basis="LONGBRIDGE_FORWARD_ADJUSTED_RESEARCH_ONLY";
 if(request.period==="day"){
 const bars=rows.filter(r=>r.day<=expected);if(bars.some(r=>scheduledUsEquityCloseHourET(r.day)===null))throw Error("Unexpected equity session");
 const scan=scanEquityEma(bars.map(r=>({...r,time:Date.parse(r.day+"T00:00:00Z")/1000})), "America/New_York",now);
 // Do not treat a calendar-unverified or noncurrent result as a usable signal.
 return {basis,provider:"Longbridge",symbol:request.symbol,frame:"D",retrievedAt:request.retrievedAt,sourceAt:scan?.asOf??null,status:scan?.recentSessionQuality?.status==="VERIFIED"?"INDICATIVE":"UNQUALIFIED",scan:scan?{...scan,observations:scan.observations.filter(o=>o.frame==="D")}:null};
 }
 const frame:Frame=request.period==="week"?"1week":"1month";
 // Native W/M candle-close measurements, NOT the canonical scanner's daily
 // price-vs-prior-period-anchor events. Do not combine those definitions.
 const today=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const levels=calculateTechnicalLevels(rows,frame,today);
 return {basis,provider:"Longbridge",symbol:request.symbol,frame:request.period==="week"?"W":"M",retrievedAt:request.retrievedAt,sourceAt:levels.asOf,status:levels.status==="OK"?"INDICATIVE":"UNQUALIFIED",levels:{...levels,events:[]},notice:"Native completed-period preview only; no cross-provider splice or chart-parity claim."};
}
export type FrozenExpectation={id:string;metric:string;period:string;unit:string;source:string;url:string;scheduledAt:string;capturedAt:string;forecast:number};
const clean=(v:unknown,max:number)=>typeof v==="string"&&v.trim()&&v.length<=max;
function validHttps(v:unknown){try{const u=new URL(String(v));return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}}
export function freezeExpectation(raw:unknown,now:Date):FrozenExpectation{
 const e=obj(raw),at=parseClock(e.scheduledAt),capture=parseClock(e.capturedAt);
 if(!["id","metric","period","unit","source"].every(k=>clean(e[k],160))||!validHttps(e.url)||!Number.isFinite(e.forecast)||!Number.isFinite(at)||!Number.isFinite(capture)||capture>=at||capture>+now)throw Error("Not a genuinely pre-release expectation");
 return {id:e.id,metric:e.metric,period:e.period,unit:e.unit,source:e.source,url:e.url,scheduledAt:e.scheduledAt,capturedAt:e.capturedAt,forecast:e.forecast};
}
// Caller supplies immutable, lawfully retained source-dated report facts.
// Never derive a first print from a revised current-vintage number.
export function compareRelease(expectation:FrozenExpectation,raw:unknown,now:Date){
 const e=freezeExpectation(expectation,now),a=obj(raw),released=parseClock(a.releasedAt),observed=parseClock(a.observedAt);
 if(a.id!==e.id||a.metric!==e.metric||a.period!==e.period||a.unit!==e.unit||a.basis!=="OFFICIAL_FIRST_PRINT"||!Number.isFinite(a.actual)||!validHttps(a.url)||!Number.isFinite(released)||!Number.isFinite(observed)||released<parseClock(e.scheduledAt)||observed<released||observed>+now)return {status:"UNQUALIFIED_ACTUAL",surprise:null};
 return {status:"MATCHED_FIRST_PRINT",surprise:Math.round((a.actual-e.forecast)*1e6)/1e6,unit:e.unit,forecast:e.forecast,actual:a.actual,releaseUrl:a.url};
}
// Local outcome arithmetic for already qualified matched observations.
// It does not change the frozen Quant forward protocol or infer an intraday
// observation from a daily close. A source/basis/window mismatch fails closed.
export function compareReaction(raw:unknown,now:Date){
 const r=obj(raw),a=obj(r.before),b=obj(r.after),start=parseClock(r.windowStart),end=parseClock(r.windowEnd);
 if(!["price","yield","spread"].includes(r.kind)||!clean(a.instrument,100)||!clean(a.source,100)||!clean(a.basis,100)||!clean(a.unit,40)||["instrument","source","basis","unit"].some(k=>a[k]!==b[k])||!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end>+now||parseClock(a.observedAt)!==start||parseClock(b.observedAt)!==end||!Number.isFinite(a.value)||!Number.isFinite(b.value)||!validHttps(a.url)||!validHttps(b.url))return {status:"UNMATCHED",change:null};
 if(r.kind==="price"&&(a.value<=0||b.value<=0)||r.kind!=="price"&&a.unit!=="percent")return {status:"UNMATCHED",change:null};
 return {status:"MATCHED",change:r.kind==="price"?100*(b.value/a.value-1):100*(b.value-a.value),unit:r.kind==="price"?"percent":"basis_points",instrument:a.instrument,windowStart:r.windowStart,windowEnd:r.windowEnd};
}
