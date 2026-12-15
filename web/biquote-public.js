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
const quoteSymbols={EURUSD:"EUR/USD",USDJPY:"USD/JPY",XAUUSD:"Gold / USD (OTC)",US500:"S&P 500 CFD",USTEC:"Nasdaq 100 CFD"};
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
  const now=clock();if(pending)return pending;
  // A failed first read must not suppress explicit refresh for 30 minutes.
  // Keep ordinary successful caching, coalescing and rate-limit protection.
  const retry=prior&&prior.status!=="READABLE"?Math.min(ttl,60000):ttl;
  if(last&&now-last<retry)return prior??empty;last=now;
  pending=(async()=>{try{const value=await load(transport,clock);prior={...value,status:"READABLE",checkedAt:new Date(clock()).toISOString(),failure:null};return prior;}
  catch(e){const failure=e?.name==="TimeoutError"||e?.name==="AbortError"?"TIMEOUT":e instanceof TypeError?"NETWORK_OR_CORS":"REJECTED_OR_INVALID";prior=prior?{...prior,status:prior.result||prior.events?.length||prior.quotes?.length?"RETAINED":"UNAVAILABLE",checkedAt:new Date(clock()).toISOString(),failure}:{...empty,status:"UNAVAILABLE",checkedAt:new Date(clock()).toISOString(),failure};return prior;}finally{pending=null;}})();return pending;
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

// Provider candle calculations are intentionally separate from exchange ETF
// analytics. The provider's UTC open-time buckets are not official sessions.
const techPeriods=[20,50,100,200],techWidths=[1,1,.5,.25];
const techStamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,7})?Z$/.test(x)?Date.parse(x):NaN;
const techDay=t=>new Date(t).toISOString().slice(0,10);
const weekStart=t=>{const d=new Date(t);d.setUTCHours(0,0,0,0);d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return +d;};
const monthStart=t=>{const d=new Date(t);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1);};
const monthIndex=t=>{const d=new Date(t);return d.getUTCFullYear()*12+d.getUTCMonth();};
// Same first-close EMA, population SD and 5x warm-up convention as core.
export function brokerEmaBand(closes,n,m){
 if(closes.length<n||closes.some(x=>!Number.isFinite(x)||x<=0))return null;
 let ema=closes[0],alpha=2/(n+1);for(const x of closes.slice(1))ema+=alpha*(x-ema);
 const tail=closes.slice(-n),mean=tail.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(tail.reduce((a,b)=>a+(b-mean)**2,0)/n);
 return {ema,sd,lower:ema-m*sd,upper:ema+m*sd,status:closes.length>=5*n?"READY":"SHORT_WARMUP"};
}
// Numerical parity with the core's Wilder 14 / Stoch 14 / SMA 3 / SMA 3.
export function brokerStochRsi(closes){
 const n=14,out=closes.map(()=>null);
 if(closes.length<=n||closes.some(c=>!Number.isFinite(c)||c<=0))return out;
 const rs=closes.map(()=>null),raw=closes.map(()=>null),ks=closes.map(()=>null);
 const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
 const rsi=(g,l)=>l===0?g===0?50:100:100-100/(1+g/l);
 let g=0,l=0;for(let i=1;i<=n;i++){const d=closes[i]-closes[i-1];g+=Math.max(d,0)/n;l+=Math.max(-d,0)/n;}rs[n]=rsi(g,l);
 for(let i=n+1;i<closes.length;i++){const d=closes[i]-closes[i-1];g=(g*(n-1)+Math.max(d,0))/n;l=(l*(n-1)+Math.max(-d,0))/n;rs[i]=rsi(g,l);}
 for(let i=2*n-1;i<rs.length;i++){const w=rs.slice(i-n+1,i+1),lo=Math.min(...w),hi=Math.max(...w);if(hi>lo)raw[i]=100*(rs[i]-lo)/(hi-lo);}
 for(let i=2;i<raw.length;i++){const w=raw.slice(i-2,i+1);if(w.every(x=>x!==null))ks[i]=avg(w);}
 for(let i=2;i<ks.length;i++){const w=ks.slice(i-2,i+1);if(w.every(x=>x!==null))out[i]={k:ks[i],d:avg(w)};}
 return out;
}
function brokerMomentum(bars,frame){
 const closes=bars.map(b=>b.close),points=brokerStochRsi(closes),a=points.at(-1),p=points.at(-2);
 if(!a||!p)return {frame,status:"UNAVAILABLE",sampleCount:bars.length};
 return {frame,status:"INDICATIVE",asOf:bars.at(-1).at,sampleCount:bars.length,k:a.k,d:a.d,deltaK:a.k-p.k,deltaD:a.d-p.d,zone:a.d>=80?"OVERBOUGHT":a.d<=20?"OVERSOLD":"MID",priorD:p.d,cross:p.k<=p.d&&a.k>a.d?"BULLISH":p.k>=p.d&&a.k<a.d?"BEARISH":"NONE"};
}
// Use only the contiguous supplied tail. Exclude the first (possibly partial)
// higher period and all open/current periods. Broker holidays / chart parity
// are not independently verified; never call these exchange-ready signals.
function brokerPeriods(bars,frame,now){
 if(frame==="D")return bars;
 const key=frame==="W"?weekStart:monthStart,current=key(now),m=new Map();
 for(const b of bars){const k=key(b.t);if(k<current)m.set(k,b);}
 const a=[...m].slice(1),tail=[];
 for(let i=a.length-1;i>=0;i--){
  if(tail.length){const next=a[i+1][0],before=a[i][0];if(frame==="W"?next-before!==7*DAY:monthIndex(next)-monthIndex(before)!==1)break;}
  tail.unshift(a[i][1]);
 }
 return tail;
}
// These explicitly listed stock-linked products have separate identities.
// Never map their derivative observations into ETF or cash-equity rows.
export const BROKER_EXTRA_SYMBOLS=Object.freeze({NVDA:"NVIDIA · stock CFD",MSFT:"Microsoft · stock CFD",ORCL:"Oracle · stock CFD",SPYUSDT:"SPY-linked USDT derivative",QQQUSDT:"QQQ-linked USDT derivative",SMHUSDT:"SMH-linked USDT derivative"});
const technicalLabel=s=>Object.hasOwn(quoteSymbols,s)?quoteSymbols[s]:Object.hasOwn(BROKER_EXTRA_SYMBOLS,s)?BROKER_EXTRA_SYMBOLS[s]:null;
export function parseBiquoteTechnical(raw,symbol,now=Date.now()){
 if(!technicalLabel(symbol)||!raw||raw.symbol!==symbol||raw.interval!=="1d"||!Array.isArray(raw.bars)||raw.bars.length>1001)throw Error("Invalid daily candle response");
 const seen=new Map();let rejected=0,open=0;
 for(const b of raw.bars){
  const t=techStamp(b?.openTime),values=[b?.open,b?.high,b?.low,b?.close];
  if(!Number.isFinite(t)||t>now||typeof b?.isOpen!=="boolean"||values.some(x=>!numeric(x)||x<=0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high)){rejected++;continue;}
  if(b.isOpen){open++;continue;}
  // Conservatively omit the latest UTC day's candle even if flagged closed.
  if(techDay(t)>=techDay(now)){open++;continue;}
  const k=techDay(t),old=seen.get(k);if(old){if(old.t!==t||old.close!==b.close||old.open!==b.open||old.high!==b.high||old.low!==b.low)throw Error("Conflicting daily candles");continue;}
  seen.set(k,{t,at:b.openTime,open:b.open,high:b.high,low:b.low,close:b.close});
 }
 if(rejected)throw Error("Invalid candle in source history");
 const sorted=[...seen.values()].sort((a,b)=>a.t-b.t);if(!sorted.length)throw Error("No completed candles");
 const bars=[];for(let i=sorted.length-1;i>=0;i--){if(bars.length&&sorted[i+1].t-sorted[i].t>7*DAY)break;bars.unshift(sorted[i]);}
 const last=bars.at(-1),status=now-last.t>6*DAY?"STALE":"INDICATIVE";
 const frames=["D","W","M"].map(frame=>{
  const a=brokerPeriods(bars,frame,now),closes=a.map(b=>b.close);
  // Higher-period bands are anchored to the latest completed period; compare
  // with the latest daily close, as in Pareto's existing scanner.
  const bands=techPeriods.map((period,i)=>{const v=brokerEmaBand(closes,period,techWidths[i]);return v?{period,multiplier:techWidths[i],...v,position:last.close>v.upper?"ABOVE":last.close<v.lower?"BELOW":"INSIDE",sampleCount:a.length,required:5*period}: {period,multiplier:techWidths[i],status:"INSUFFICIENT",sampleCount:a.length,required:5*period};});
  return {frame,anchorAt:a.at(-1)?.at??null,bars:a.length,bands,momentum:brokerMomentum(a,frame)};
 });
 const returns=Object.fromEntries([1,3,5].map(n=>[n,bars.length>n?100*(last.close/bars.at(-1-n).close-1):null]));
 const windowDates=Object.fromEntries([1,3,5].map(n=>[n,bars.length>n?bars.slice(-(n+1)).map(b=>b.at):null]));
 const events=[];
 const prior=bars.at(-2);
 if(prior&&last.t-prior.t<=4*DAY){
  for(const b of frames[0].bands){
   if(b.status!=="READY")continue;
   const old=brokerEmaBand(bars.slice(0,-1).map(x=>x.close),b.period,b.multiplier);
   if(!old||old.status!=="READY"||old.upper<=old.lower||b.upper<=b.lower)continue;
   const prev=prior.close>old.upper?"ABOVE":prior.close<old.lower?"BELOW":"INSIDE";
   const add=(kind,direction,level,description)=>events.push({id:symbol+"|D|"+b.period+"|"+kind+"|"+last.at,frame:"D",period:b.period,kind,direction,level,description,asOf:last.at});
   if(prev!==b.position){
    if(b.position==="ABOVE")add("BAND_BREAK","UP",b.upper,"Closed above upper band");
    else if(b.position==="BELOW")add("BAND_BREAK","DOWN",b.lower,"Closed below lower band");
    else if(prev==="BELOW")add("BAND_REENTRY","UP",b.lower,"Closed back inside from below");
    else if(prev==="ABOVE")add("BAND_REENTRY","DOWN",b.upper,"Closed back inside from above");
   }
   // Retest uses the previous completed candle's frozen envelope, not today's moving level.
   if(last.close>old.lower&&last.close<old.upper){
    if(last.low<=old.lower&&last.high<old.upper&&prior.close>=old.lower)add("SUPPORT_RETEST","UP",old.lower,"Touched prior lower band and closed inside");
    if(last.high>=old.upper&&last.low>old.lower&&prior.close<=old.upper)add("RESISTANCE_RETEST","DOWN",old.upper,"Touched prior upper band and closed inside");
   }
  }
  const m=frames[0].momentum;
  if(m.status==="INDICATIVE"){
   const old=m.priorD,d=m.d;const add=(kind,direction,description)=>events.push({id:symbol+"|D|"+kind+"|"+last.at,frame:"D",period:null,kind,direction,level:null,description,asOf:last.at});
   if(old<=20&&d>20)add("ZONE_EXIT","UP","Daily Stoch RSI D exited oversold");
   else if(old>=80&&d<80)add("ZONE_EXIT","DOWN","Daily Stoch RSI D exited overbought");
   if(m.cross!=="NONE")add("STOCH_CROSS",m.cross==="BULLISH"?"UP":"DOWN","Daily Stoch RSI "+m.cross.toLowerCase()+" crossover");
   else if(Math.abs(m.deltaD)>=10)add("MOMENTUM_SHIFT",m.deltaD>0?"UP":"DOWN","Daily D-line shift "+m.deltaD.toFixed(2)+" pts");
  }
 }
 return {symbol,label:technicalLabel(symbol),status,asOf:last.at,close:last.close,closeHistory:bars.length>=4?bars.slice(-4).map(b=>({date:b.at,close:b.close})):[],returns,windowDates,frames,events,closedBars:bars.length,excludedOpen:open,excludedEarlier:sorted.length-bars.length,source:"Biquote indicative mid candles"};
}
// At most five read-only requests per half-hour per tab. Each source has its
// own fallback state; one failed symbol never discards another's observations.
const techReaders=Object.fromEntries(Object.keys(quoteSymbols).map(symbol=>[symbol,boundedReader(async(transport,clock)=>{
 const u=new URL("https://biquote.io/api/"+symbol+"/ohlc");u.searchParams.set("interval","1d");u.searchParams.set("limit","500");
 return {result:parseBiquoteTechnical(await boundedJson(u.href,transport,350000),symbol,clock())};
},30*60000,{result:null,status:"UNAVAILABLE"})]));
// Shared single-instrument reader for the owner PowerStack gold card.
export async function readBiquoteGold(transport=fetch,clock=()=>Date.now()){
 return {symbol:"XAUUSD",label:quoteSymbols.XAUUSD,...await techReaders.XAUUSD(transport,clock)};
}
export async function readBiquoteTechnical(transport=fetch,clock=()=>Date.now()){
 const entries=await Promise.all(Object.entries(techReaders).map(async([symbol,read])=>({symbol,label:quoteSymbols[symbol],...await read(transport,clock)})));
 return {entries,expected:entries.length,readable:entries.filter(x=>x.result&&x.status==="READABLE").length,asOf:new Date(clock()).toISOString()};
}

// Reuse only the already fetched broker observations. Never treat these as
// official cash-index/ETF sessions or publish the underlying provider series.
export function brokerResearch(feed,now=Date.now()){
 const entries=Array.isArray(feed?.entries)?feed.entries.slice(0,5):[],by=new Map(),duplicates=new Set();
 for(const e of entries){if(!Object.hasOwn(quoteSymbols,e?.symbol)||e.result?.symbol!==e.symbol)continue;if(by.has(e.symbol))duplicates.add(e.symbol);else by.set(e.symbol,e);}
 const usable=e=>e&&!duplicates.has(e.symbol)&&e.status==="READABLE"&&e.result?.status==="INDICATIVE"&&Number.isFinite(techStamp(e.result.asOf))&&techStamp(e.result.asOf)<=now&&now-techStamp(e.result.asOf)<=6*DAY;
 const valid=[...by.values()].filter(usable),pairs=[["USTEC","US500","Nasdaq CFD vs S&P CFD"],["XAUUSD","US500","Gold vs S&P CFD"],["EURUSD","USDJPY","EUR/USD vs USD/JPY"]];
 const relationships=pairs.map(([a,b,label])=>{
  const l=by.get(a),r=by.get(b),windows=[1,3,5].flatMap(n=>{
   const x=l?.result?.windowDates?.[n],y=r?.result?.windowDates?.[n],left=l?.result?.returns?.[n],right=r?.result?.returns?.[n];
   if(!usable(l)||!usable(r)||!Array.isArray(x)||!Array.isArray(y)||x.length!==n+1||y.length!==n+1||x.some((v,i)=>v!==y[i])||!Number.isFinite(left)||!Number.isFinite(right))return [];
   return [{n,left,right,gap:left-right,asOf:x.at(-1)}];
  });return {a,b,label,windows,state:windows.length?"MATCHED_BROKER_BUCKETS":"UNAVAILABLE"};
 });
 const events=valid.flatMap(e=>(Array.isArray(e.result.events)?e.result.events:[]).filter(x=>x.asOf===e.result.asOf).map(x=>({...x,symbol:e.symbol,label:e.label})));
 const candidates=[];
 for(const e of valid){
  const r=e.result,frames=r.frames??[],d=frames.find(x=>x.frame==="D"),m=d?.momentum,close=r.close;
  const higher=frames.flatMap(f=>f.frame==="D"?f.bands.filter(b=>b.period===200&&b.status==="READY"):f.bands.filter(b=>[20,50].includes(b.period)&&b.status==="READY"));
  if(!m||m.status!=="INDICATIVE"||!Number.isFinite(m.deltaD)||!Number.isFinite(close))continue;
  const rising=m.deltaD>0&&(m.cross==="BULLISH"||m.priorD<=20&&m.d>20||m.deltaD>=10);
  const falling=m.deltaD<0&&(m.cross==="BEARISH"||m.priorD>=80&&m.d<80||m.deltaD<=-10);
  const support=higher.some(b=>Number.isFinite(b.ema)&&close>=b.ema),opposed=higher.some(b=>Number.isFinite(b.ema)&&close<b.ema);
  const ev=events.filter(x=>x.symbol===e.symbol&&[20,50].includes(x.period));
  const reclaim=ev.find(x=>["BAND_REENTRY","SUPPORT_RETEST"].includes(x.kind)&&x.direction==="UP"),breakdown=ev.find(x=>x.kind==="BAND_BREAK"&&x.direction==="DOWN");
  let kind=null,why=null;
  if(rising&&opposed||falling&&support){kind="TIMEFRAME_CONFLICT";why="Daily momentum opposes a ready higher-period anchor.";}
  else if(reclaim&&rising&&support&&!opposed){kind="RECOVERY_TEST";why=reclaim.description+"; rising D line and supportive higher anchor.";}
  else if(breakdown&&falling){kind="BREAKDOWN_TEST";why=breakdown.description+"; falling D line. Higher-timeframe confirmation separate.";}
  if(kind)candidates.push({symbol:e.symbol,kind,asOf:r.asOf,why,nextTest:"Check the next completed candle and exact session/chart alignment; no entry verified."});
 }
 return {valid:valid.length,expected:5,relationships,events:events.sort((a,b)=>b.asOf.localeCompare(a.asOf)||a.symbol.localeCompare(b.symbol)||a.id.localeCompare(b.id)),candidates};
}

// 4H rolling window. Read only after explicit user action. Do not seed a
// longer indicator from D candles, aggregate an open bar or invent missing bars.
export function parseBiquoteFourHour(raw,symbol,now=Date.now()){
 const H=4*3600000,label=technicalLabel(symbol);
 if(!label||!raw||raw.symbol!==symbol||raw.interval!=="4h"||!Array.isArray(raw.bars)||raw.bars.length>181)throw Error("Invalid 4H response");
 const by=new Map();let open=0;
 for(const b of raw.bars){
  const t=techStamp(b?.openTime),v=[b?.open,b?.high,b?.low,b?.close];
  if(!Number.isFinite(t)||t>now||t%H!==0||typeof b?.isOpen!=="boolean"||v.some(x=>!numeric(x)||x<=0)||b.high<Math.max(b.open,b.close,b.low)||b.low>Math.min(b.open,b.close,b.high))throw Error("Invalid 4H candle");
  if(b.isOpen||t+H>now){open++;continue;}
  const x={t,at:new Date(t).toISOString(),open:b.open,high:b.high,low:b.low,close:b.close};
  const old=by.get(t);if(old&&JSON.stringify(old)!==JSON.stringify(x))throw Error("Conflicting 4H candle");by.set(t,x);
 }
 const sorted=[...by.values()].sort((a,b)=>a.t-b.t);
 if(!sorted.length)throw Error("No completed 4H candles");
 // Keep weekend/holiday gaps explicitly counted, not filled. Provider session
 // boundaries unknown, so every result is indicative rather than chart-ready.
 const last=sorted.at(-1),bars=sorted.slice(-180),gaps=bars.slice(1).filter((b,i)=>b.t-bars[i].t>H).length;
 const status=now-(last.t+H)>3*DAY?"STALE":"INDICATIVE";
 const closes=bars.map(b=>b.close);
 const bands=techPeriods.map((period,i)=>{const v=brokerEmaBand(closes,period,techWidths[i]);return v?{period,multiplier:techWidths[i],...v,position:last.close>v.upper?"ABOVE":last.close<v.lower?"BELOW":"INSIDE",sampleCount:bars.length,required:5*period}:{period,multiplier:techWidths[i],status:"INSUFFICIENT",sampleCount:bars.length,required:5*period};});
 return {symbol,label,status,frame:"4H",asOf:last.at,close:last.close,bands,momentum:brokerMomentum(bars,"4H"),sampleCount:bars.length,openExcluded:open,gaps,basis:"SUPPLIED_BROKER_UTC_BUCKETS",source:"Biquote indicative mid candles"};
}
const optionalReaders=new Map();
export async function readBiquoteExtra(symbol,interval,transport=fetch,clock=()=>Date.now()){
 if(!technicalLabel(symbol)||!(interval==="1d"&&Object.hasOwn(BROKER_EXTRA_SYMBOLS,symbol)))return {status:"UNAVAILABLE",result:null};
 const key=symbol+"|"+interval;
 if(!optionalReaders.has(key))optionalReaders.set(key,boundedReader(async(t,c)=>{
  const u=new URL("https://biquote.io/api/"+symbol+"/ohlc");u.searchParams.set("interval",interval);u.searchParams.set("limit","500");
  const raw=await boundedJson(u.href,t,350000);
  return {result:parseBiquoteTechnical(raw,symbol,c())};
 },30*60000,{status:"UNAVAILABLE",result:null}));
 return optionalReaders.get(key)(transport,clock);
}
