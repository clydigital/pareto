import {fedDecisionEvent,readFedDecision} from "../collectors/fed-policy-decision.ts";
import {safeSource} from "../core/macro-conditions.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const str=(v:unknown,max=160):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const stamp=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
const n=(v:unknown):v is number=>typeof v==="number"&&Number.isFinite(v);
type Value={value:number;at:string;source:string;url:string};
function value(raw:unknown,now:Date):Value|null{const r=obj(raw),t=stamp(r.at);return n(r.value)&&Number.isFinite(t)&&t<=+now&&str(r.source)&&safeSource(r.url)?{value:r.value,at:r.at as string,source:r.source,url:r.url}:null;}
export function readCalendar(input:unknown,now:Date){
 const r=obj(input),raw=r.version===1&&Array.isArray(r.events)&&r.events.length<=500?r.events:[];
 const items=[],seen=new Set<string>(),duplicates=new Set<string>();
 for(const x of raw){const e=obj(x),t=stamp(e.scheduledAt),checked=stamp(e.scheduleCheckedAt);
 if(!str(e.id,100)||!str(e.title)||!str(e.period,60)||!["US","EU","JP","UK","CN","MY","AU","CA","NZ","CH","GLOBAL"].includes(String(e.region))||!["HIGH","MEDIUM","LOW"].includes(String(e.importance))||!["percent","index","thousands","millions","bps","decision"].includes(String(e.unit))||!Number.isFinite(t)||!Number.isFinite(checked)||checked>+now||!safeSource(e.scheduleUrl))continue;
 if(seen.has(e.id)){duplicates.add(e.id);continue;}seen.add(e.id);
 const forecasts=(Array.isArray(e.forecasts)?e.forecasts:[]).map(v=>value(v,now)).filter((v):v is Value=>!!v&&stamp(v.at)<t).sort((a,b)=>stamp(b.at)-stamp(a.at));
 let forecast=forecasts[0]??null;if(forecast&&forecasts.some(v=>stamp(v.at)===stamp(forecast!.at)&&v.value!==forecast!.value))forecast=null;
 const releases=(Array.isArray(e.releases)?e.releases:[]).map(v=>value(v,now)).filter((v):v is Value=>!!v&&stamp(v.at)>=t).sort((a,b)=>stamp(a.at)-stamp(b.at));
 let first=releases[0]??null;if(first&&releases.some(v=>stamp(v.at)===stamp(first!.at)&&v.value!==first!.value))first=null;
 let latest=first?releases.at(-1)??null:null;if(latest&&releases.some(v=>stamp(v.at)===stamp(latest!.at)&&v.value!==latest!.value))latest=null;
 const surprise=first&&forecast?Math.round((first.value-forecast.value)*1000000)/1000000:null;
 const policy=readFedDecision(e.policyDecision,now);
 const policyDecision=policy&&fedDecisionEvent(e)&&e.unit==="percent"&&Date.parse(policy.scheduledAt)===t?policy:null;
 items.push({policyDecision,id:e.id,title:e.title,period:e.period,region:String(e.region),importance:String(e.importance),unit:String(e.unit),scheduledAt:new Date(t).toISOString(),scheduleCheckedAt:e.scheduleCheckedAt as string,scheduleUrl:e.scheduleUrl,status:t>+now?"UPCOMING":first?"RELEASED":"AWAITING_ACTUAL",forecast,firstActual:first,latestActual:latest,surprise,previous:value(e.previous,now)});
 }
 const unique=items.filter(e=>!duplicates.has(e.id)).sort((a,b)=>stamp(a.scheduledAt)-stamp(b.scheduledAt));
 return {events:unique,upcoming:unique.filter(e=>e.status==="UPCOMING"),released:unique.filter(e=>e.status==="RELEASED"),awaiting:unique.filter(e=>e.status==="AWAITING_ACTUAL")};
}
