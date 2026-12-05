// Direct browser display of public biquote data. Never publish raw quotes through Pareto's API.
// Source terms: https://api.biquote.io/terms.html. Broker/CFD quotes are indicative, not cash-index closes.
export const BIQUOTE_CREDIT="https://api.biquote.io/";
const DAY=86400000;
const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(x)?Date.parse(x):NaN;
const numeric=x=>typeof x==="number"&&Number.isFinite(x)&&Math.abs(x)<=1e15;
const text=(x,n=180)=>typeof x==="string"&&x.trim().length&&x.length<=n;
const regions={US:"US",EU:"EU",GB:"UK",JP:"JP",CN:"CN",AU:"AU",CA:"CA",NZ:"NZ",MY:"MY",CH:"CH",DE:"DE",FR:"FR",HK:"HK",SG:"SG",IN:"IN",KR:"KR",BR:"BR",MX:"MX",ZA:"ZA",TR:"TR",NO:"NO",SE:"SE"};
const mult={none:"",thousands:"K",millions:"M",billions:"B",trillions:"T"};
function displayValue(x,e){
 if(!numeric(x)||!Object.hasOwn(mult,e.multiplier))return null;
 const suffix=mult[e.multiplier],unit=e.unit==="percent"?"%":e.unit==="bps"?" bp":"";
 return String(x)+suffix+unit;
}
export function parseBiquoteCalendar(raw,now=Date.now(),from=now-14*DAY,to=now+15*DAY){
 if(!Array.isArray(raw)||raw.length>2500)throw Error("Invalid biquote calendar");
 const seen=new Set(),events=[];
 for(const e of raw){
  if(!e||!text(e.id,100)||!/^[ab]:\d+$/.test(e.id)||seen.has(e.id)||!text(e.eventId,100)||!text(e.name)||!Object.hasOwn(regions,e.countryCode)||!["high","medium","low"].includes(e.importance)||!["event","indicator","holiday"].includes(e.type)||!["exact","date","tentative","notime","dateOnly","date-only"].includes(e.timeMode))continue;
  const at=stamp(e.time);if(!Number.isFinite(at)||at<from||at>to)continue;seen.add(e.id);
  const exact=e.timeMode==="exact",actual=exact&&at<=now?displayValue(e.actual,e):null,forecast=displayValue(e.forecast,e),previous=displayValue(e.previous,e),revision=displayValue(e.revisedPrevious,e);
  // Reported values are one vendor's observations, not independent official first-print evidence.
  const unit=e.unit==="percent"?" pp":e.unit==="bps"?" bp":mult[e.multiplier]??"";
  const surprise=actual!==null&&forecast!==null&&numeric(e.actual)&&numeric(e.forecast)?{value:Math.round((e.actual-e.forecast)*1e6)/1e6,unit}:null;
  events.push({id:"biq:"+e.id,seriesId:e.eventId,title:e.name,region:regions[e.countryCode],importance:e.importance.toUpperCase(),period:Number.isFinite(stamp(e.period))?e.period.slice(0,10):"Not specified",scheduledAt:e.time,scheduleCheckedAt:new Date(now).toISOString(),scheduleUrl:BIQUOTE_CREDIT,scheduleBasis:"MARKET_PROVIDER",providerName:"Biquote",providerConfidence:"provider_reported",providerStatus:exact?"scheduled":"tentative",timeMode:exact?"exact":"date_only",metricUnit:text(e.unit,40)?e.unit:null,metricMultiplier:mult[e.multiplier]??null,providerValues:{forecast,previous,actual,surprise,revisedPrior:revision,forecastBasis:forecast!==null&&exact&&at>now?"PRE_RELEASE_OBSERVED":forecast!==null?"PROVIDER_REPORTED":null,previousBasis:previous!==null&&exact&&at>now?"PRE_RELEASE_OBSERVED":previous!==null?"PROVIDER_REPORTED":null},firstActual:null,forecast:null,previous:null,surprise:null});
 }
 if(raw.length&&!events.length)throw Error("No validated biquote events");
 return {events,asOf:new Date(now).toISOString(),rejected:raw.length-events.length,sourceTimeBasis:"RETRIEVED_AT_NOT_PROVIDER_GENERATION"};
}
const quoteSymbols={EURUSD:"EUR/USD",USDJPY:"USD/JPY",XAUUSD:"Gold / USD (OTC)",US500:"S&P 500 CFD",NAS100:"Nasdaq 100 CFD"};
export function parseBiquoteQuotes(raw,now=Date.now()){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))throw Error("Invalid biquote quote response");
 const quotes=[];
 for(const [symbol,label] of Object.entries(quoteSymbols)){
  const q=raw[symbol];if(!q||q.symbol!==symbol||!numeric(q.bid)||!numeric(q.ask)||!numeric(q.mid)||q.bid<=0||q.ask<q.bid||q.mid<q.bid||q.mid>q.ask||Math.abs(q.mid-(q.bid+q.ask)/2)>Math.max(0.0000001,q.mid*0.000001)||!["open","closed"].includes(q.marketState)||typeof q.stale!=="boolean"||!text(q.source,80))continue;
  const at=stamp(q.timestamp);if(!Number.isFinite(at)||at>now+120000||now-at>7*DAY)continue;
  const state=q.marketState==="closed"?"CLOSED_LAST":q.stale||now-at>300000?"STALE":"INDICATIVE";
  quotes.push({symbol,label,mid:q.mid,at:q.timestamp,status:state,source:q.source,change:state==="INDICATIVE"&&numeric(q.dayDiffPercent)?q.dayDiffPercent:null});
 }
 if(!quotes.length)throw Error("No validated quotes");
 return {quotes,asOf:new Date(now).toISOString(),expected:Object.keys(quoteSymbols).length};
}
async function boundedJson(url,transport,max=1200000){
 const r=await transport(url,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000),headers:{accept:"application/json"}});
 if(!r.ok||!r.body){await r.body?.cancel().catch(()=>{});throw Error("Source unavailable");}
 const reader=r.body.getReader(),decoder=new TextDecoder();let n=0,s="";
 try{while(true){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>max)throw Error("Response too large");s+=decoder.decode(c.value,{stream:true});}return JSON.parse(s+decoder.decode());}
 finally{await reader.cancel().catch(()=>{});}
}
function boundedReader(load,ttl,empty){
 let prior=null,last=0,pending=null;
 return async(transport=fetch,clock=()=>Date.now())=>{
  const now=clock();if(pending)return pending;if(last&&now-last<ttl)return prior??empty;last=now;
  pending=(async()=>{try{const value=await load(transport,clock);prior={...value,status:"READABLE",checkedAt:new Date(clock()).toISOString()};return prior;}
  catch{prior=prior?{...prior,status:"RETAINED",checkedAt:new Date(clock()).toISOString()}:{...empty,status:"UNAVAILABLE",checkedAt:new Date(clock()).toISOString()};return prior;}finally{pending=null;}})();return pending;
 };
}
export const readBiquoteCalendar=boundedReader(async(transport,clock)=>{
 const now=clock(),from=new Date(now-14*DAY).toISOString().slice(0,10),to=new Date(now+14*DAY).toISOString().slice(0,10);
 const u=new URL("https://biquote.io/api/calendar");u.searchParams.set("from",from);u.searchParams.set("to",to);u.searchParams.set("countries",Object.keys(regions).join(","));
 const raw=await boundedJson(u.href,transport,1500000);return parseBiquoteCalendar(raw,clock(),Date.parse(from),Date.parse(to)+DAY);
},15*60000,{events:[],status:"UNAVAILABLE"});
export const readBiquoteQuotes=boundedReader(async(transport,clock)=>{
 const u=new URL("https://biquote.io/api/latest");for(const s of Object.keys(quoteSymbols))u.searchParams.append("symbols",s);
 return parseBiquoteQuotes(await boundedJson(u.href,transport,100000),clock());
},5*60000,{quotes:[],status:"UNAVAILABLE"});
