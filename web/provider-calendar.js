// Public display-only adapter. Provider explicitly allows websites to display the feed.
export const CALENDAR_URL="https://showmytrades.com/api/public/calendar/v1?impact=high,medium&days=14";
export const CALENDAR_CREDIT="https://showmytrades.com/tools/economic-calendar";
const regions={USD:"US",EUR:"EU",GBP:"UK",JPY:"JP",CNY:"CN",AUD:"AU",CAD:"CA",NZD:"NZ",CHF:"CH"};
const validTime=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(x)&&Number.isFinite(Date.parse(x));
const label=(v,max)=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const numberString=x=>typeof x==="string"&&x.length<=40&&/^[-+−]?[$€£¥]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?\s*(?:%|[KMBT]|bps|bp)?$/i.test(x.trim())?x.trim():null;
function quantity(x){
 if(!x)return null;
 const m=x.replaceAll(",","").replace("−","-").match(/^([-+]?\d+(?:\.\d+)?)\s*(%|[KMBT]|bps|bp)?$/i);
 if(!m)return null;const suffix=(m[2]??"").toLowerCase(),scales={k:1e3,m:1e6,b:1e9,t:1e12};
 const v=Number(m[1])*(scales[suffix]??1);
 return Number.isFinite(v)&&Math.abs(v)<=1e15?{value:v,unit:suffix==="%"?"percent":suffix==="bps"||suffix==="bp"?"bps":suffix?"count":"plain"}:null;
}
function difference(actual,forecast){
 const a=quantity(actual),f=quantity(forecast);if(!a||!f||a.unit!==f.unit)return null;
 const n=Math.round((a.value-f.value)*1e6)/1e6;
 return {value:n,unit:a.unit==="percent"?" pp":a.unit==="bps"?" bp":""};
}
export function parseProviderCalendar(p,now=Date.now()){
 if(!p||!validTime(p.generated_at)||!validTime(p.server_time_iso)||!Number.isSafeInteger(p.server_time)||Math.abs(Date.parse(p.server_time_iso)-p.server_time*1000)>1000||Date.parse(p.generated_at)>Date.parse(p.server_time_iso)||Date.parse(p.server_time_iso)>now+120000||now-Date.parse(p.server_time_iso)>3600000||!validTime(p.from)||!validTime(p.to)||Date.parse(p.from)>Date.parse(p.generated_at)||Date.parse(p.to)<Date.parse(p.generated_at)||Date.parse(p.to)-Date.parse(p.from)>31*86400000||!Array.isArray(p.events)||p.events.length>1500||p.count!==p.events.length)throw Error("Invalid calendar envelope");
 const stamp=Date.parse(p.generated_at),seen=new Set(),events=[];
 for(const e of p.events){
  if(!e||!label(e.id,128)||!/^[a-zA-Z0-9._-]+$/.test(e.id)||seen.has(e.id)||!label(e.title,180)||!Object.hasOwn(regions,e.currency)||!["high","medium","low","holiday"].includes(e.impact)||!validTime(e.time)||!Number.isSafeInteger(e.ts)||Math.abs(e.ts*1000-Date.parse(e.time))>1000||Date.parse(e.time)<Date.parse(p.from)||Date.parse(e.time)>Date.parse(p.to)||!["scheduled","moved","tentative"].includes(e.status)||!["official","sources_agree","single_source","sources_disagree"].includes(e.confidence))continue;
  seen.add(e.id);
  const at=Date.parse(e.time),forecast=numberString(e.forecast),previous=numberString(e.previous),actual=stamp>=at?numberString(e.actual):null;
  events.push({id:"smt:"+e.id,title:e.title,region:regions[e.currency],importance:e.impact==="holiday"?"LOW":e.impact.toUpperCase(),period:/^20\d{2}-(?:0[1-9]|1[0-2])(?:-\d{2})?$/.test(e.period??"")?e.period:"Not specified",scheduledAt:e.time,scheduleCheckedAt:p.generated_at,scheduleUrl:CALENDAR_CREDIT,scheduleBasis:"MARKET_PROVIDER",providerConfidence:e.confidence,providerStatus:e.status,providerValues:{forecast,previous,actual,surprise:actual?difference(actual,forecast):null,forecastBasis:forecast&&stamp<at?"PRE_RELEASE_OBSERVED":forecast?"PROVIDER_REPORTED":null,previousBasis:previous&&stamp<at?"PRE_RELEASE_OBSERVED":previous?"PROVIDER_REPORTED":null},firstActual:null,forecast:null,previous:null,surprise:null});
 }
 if(p.events.length&&!events.length)throw Error("No valid calendar rows");
 return {events,asOf:p.generated_at,serverAt:p.server_time_iso,rejected:p.events.length-events.length};
}
// Retain completed events already observed in the tab, not cancelled or vanished future events.
// Keep captured pre-release forecasts distinct from the provider-reported final estimate.
export function mergeProviderCalendar(prior,next,now=Date.now()){
 const previous=new Map((prior?.events??[]).map(e=>[e.id,e]));
 const fresh=next.events.map(e=>{
  const old=previous.get(e.id),v=e.providerValues;
  if(!old||old.scheduledAt!==e.scheduledAt||old.period!==e.period||old.title!==e.title)return e;
  const p=old.providerValues,at=Date.parse(e.scheduledAt),wasPre=p.forecastBasis==="PRE_RELEASE_OBSERVED"&&p.forecast!==null;
  if(Date.parse(e.scheduleCheckedAt)>=at){
   const captured=p.capturedForecast??(wasPre?p.forecast:null);
   if(captured!==null&&captured!==undefined){
    v.capturedForecast=captured;
    if(!v.forecast){v.forecast=captured;v.forecastBasis="PRE_RELEASE_OBSERVED";}
    else if(v.forecast===captured)v.forecastBasis="PRE_RELEASE_OBSERVED";
   }
   const prior=p.priorBeforeRelease??(p.previousBasis==="PRE_RELEASE_OBSERVED"?p.previous:null);
   if(prior!==null&&prior!==undefined){v.priorBeforeRelease=prior;v.revisedPrior=v.previous&&v.previous!==prior?v.previous:null;}
  }
  if(!v.actual&&p.actual){v.actual=p.actual;v.actualRetained=true;}
  v.surprise=v.actual?difference(v.actual,v.forecast):null;
  return e;
 });
 const ids=new Set(fresh.map(e=>e.id));
 const past=(prior?.events??[]).filter(e=>!ids.has(e.id)&&e.providerValues.actual&&Date.parse(e.scheduledAt)<=now&&Date.parse(e.scheduledAt)>=now-14*86400000);
 return {...next,events:[...fresh,...past].sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt)).slice(0,1500)};
}
let cache=null,lastAttempt=0,inflight=null;
export async function readProviderCalendar(transport=fetch,clock=()=>Date.now()){
 const now=clock();
 if(inflight)return inflight;
 if(lastAttempt&&now-lastAttempt<15*60000)return cache??{status:"UNAVAILABLE",events:[]};
 lastAttempt=now;
 inflight=(async()=>{try{
  const r=await transport(CALENDAR_URL,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(6000),headers:{accept:"application/json"}});
  if(!r.ok||!r.body)throw Error("Calendar source unavailable");
  const reader=r.body.getReader();let n=0,s="";const decoder=new TextDecoder();
  try{while(true){const c=await reader.read();if(c.done)break;n+=c.value.length;if(n>1200000)throw Error("Calendar too large");s+=decoder.decode(c.value,{stream:true});}s+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
  const next=parseProviderCalendar(JSON.parse(s),clock());
  cache={...mergeProviderCalendar(cache,next,clock()),status:clock()-Date.parse(next.asOf)>3600000?"STALE":"READABLE",checkedAt:new Date(clock()).toISOString()};
  return cache;
 }catch{cache=cache?{...cache,status:"RETAINED",checkedAt:new Date(clock()).toISOString()}:{status:"UNAVAILABLE",events:[],checkedAt:new Date(clock()).toISOString()};return cache;}finally{inflight=null;}})();
 return inflight;
}
