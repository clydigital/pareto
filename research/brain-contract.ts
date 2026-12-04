import {createHash} from "node:crypto";
import {CREATORS,LANES,POLICY_VERSION,SOURCE_CLASSES,THESIS_STATES,GAP_STATES,type Lane} from "./brain-policy.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const str=(x:unknown,max=300):x is string=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
const id=(x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$/.test(x);
const iso=(x:unknown):x is string=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const url=(x:unknown):x is string=>{if(!str(x,2048))return false;try{const u=new URL(x);return u.protocol==="https:"&&!u.username&&!u.password&&!Array.from(u.searchParams.keys()).some(k=>/token|api.?key|password|secret|signature|credential|auth/i.test(k));}catch{return false;}};
const regions=["US","Asia","Europe","Other"];
const finite=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const uniq=(a:string[])=>new Set(a).size===a.length;
function stamp(x:unknown,asOf:string){return iso(x)&&Date.parse(x)<=Date.parse(asOf);}
export type Source={id:string;originalId:string;publisher:string;url:string;class:typeof SOURCE_CLASSES[number];observedAt:string;retrievedAt:string;summary:string;primaryRegion:string;affectedRegions:string[];rights:"MODEL_ALLOWED"|"LOCAL_ONLY";creator?:string;videoId?:string;transcriptStatus?:"FULL"|"PARTIAL"|"UNAVAILABLE";publishedAt?:string};
export type Measurement={id:string;sourceId:string;instrument:string;metric:string;value:number;unit:string;currency:string;period:string;basis:string;adjustment:string;benchmark:string;method:string;observedAt:string};
export type Packet={version:1;id:string;asOf:string;lane:Lane;previousEditionId:string|null;sources:Source[];measurements:Measurement[];gaps:string[];theses:{id:string;question:string;priorView:string;nextTest:string}[]};
export function validatePacket(input:unknown,now:Date):Packet{
 const p=obj(input);
 if(p.version!==1||!id(p.id)||!iso(p.asOf)||Date.parse(p.asOf)>+now||typeof p.lane!=="string"||!Object.hasOwn(LANES,p.lane)||p.previousEditionId!==null&&!id(p.previousEditionId)||!Array.isArray(p.sources)||p.sources.length>100||!Array.isArray(p.measurements)||p.measurements.length>300||!Array.isArray(p.gaps)||p.gaps.length>40||!p.gaps.every((x:unknown)=>str(x,400))||!Array.isArray(p.theses)||p.theses.length>30)throw Error("Invalid research packet");
 const sources:Source[]=p.sources.map((raw:unknown)=>{
 const s=obj(raw);if(!id(s.id)||!str(s.originalId,200)||!str(s.publisher,120)||!url(s.url)||!SOURCE_CLASSES.includes(s.class)||!stamp(s.observedAt,p.asOf)||!stamp(s.retrievedAt,p.asOf)||Date.parse(s.observedAt)>Date.parse(s.retrievedAt)||!str(s.summary,1500)||!regions.includes(s.primaryRegion)||!Array.isArray(s.affectedRegions)||s.affectedRegions.length>4||!s.affectedRegions.every((r:unknown)=>regions.includes(String(r)))||!uniq(s.affectedRegions)||!["MODEL_ALLOWED","LOCAL_ONLY"].includes(s.rights))throw Error("Invalid source receipt");
 let creator={};
 if(s.class==="CREATOR"){
 if(!CREATORS.includes(s.creator)||typeof s.videoId!=="string"||!/^[A-Za-z0-9_-]{11}$/.test(s.videoId)||s.url!=="https://www.youtube.com/watch?v="+s.videoId||!["FULL","PARTIAL","UNAVAILABLE"].includes(s.transcriptStatus)||!stamp(s.publishedAt,p.asOf)||Date.parse(s.publishedAt)>Date.parse(s.observedAt))throw Error("Invalid creator receipt");
 creator={creator:s.creator,videoId:s.videoId,transcriptStatus:s.transcriptStatus,publishedAt:s.publishedAt};
 }
 return {id:s.id,originalId:s.originalId,publisher:s.publisher,url:s.url,class:s.class,observedAt:s.observedAt,retrievedAt:s.retrievedAt,summary:s.summary,primaryRegion:s.primaryRegion,affectedRegions:s.affectedRegions,rights:s.rights,...creator};
 });
 if(!uniq(sources.map(s=>s.id)))throw Error("Duplicate source ID");
 const byId=new Map(sources.map(s=>[s.id,s]));
 const measurements:Measurement[]=p.measurements.map((raw:unknown)=>{const m=obj(raw),s=byId.get(m.sourceId);
 if(!id(m.id)||!s||!["PRIMARY","MARKET_DATA"].includes(s.class)||!finite(m.value)||Math.abs(m.value)>1e16||!["instrument","metric","unit","currency","period","basis","adjustment","benchmark","method"].every(k=>str(m[k],160))||!stamp(m.observedAt,p.asOf)||Date.parse(m.observedAt)>Date.parse(s.retrievedAt))throw Error("Invalid measurement");
 return {id:m.id,sourceId:m.sourceId,instrument:m.instrument,metric:m.metric,value:m.value,unit:m.unit,currency:m.currency,period:m.period,basis:m.basis,adjustment:m.adjustment,benchmark:m.benchmark,method:m.method,observedAt:m.observedAt};});
 if(!uniq(measurements.map(m=>m.id)))throw Error("Duplicate measurement ID");
 const theses=p.theses.map((x:unknown)=>{const t=obj(x);if(!id(t.id)||!str(t.question,300)||!str(t.priorView,600)||!str(t.nextTest,300))throw Error("Invalid prior thesis");return {id:t.id,question:t.question,priorView:t.priorView,nextTest:t.nextTest};});if(!uniq(theses.map((t:any)=>t.id)))throw Error("Duplicate thesis ID");
 return {version:1,id:p.id,asOf:p.asOf,lane:p.lane,previousEditionId:p.previousEditionId,sources,measurements,gaps:p.gaps,theses};
}
export const packetHash=(p:Packet)=>createHash("sha256").update(JSON.stringify(p)).digest("hex");
export function auditPair(a:Measurement,b:Measurement){
 const keys=["instrument","metric","unit","currency","period","basis","adjustment","benchmark","method"] as const;
 const mismatch=keys.filter(k=>a[k]!==b[k]);
 return mismatch.length?{status:"NOT_COMPARABLE",mismatch,delta:null}:{status:"CHECKED",mismatch,delta:b.value-a.value};
}
export function packetAudit(p:Packet){
 const groups=new Map<string,string[]>();for(const s of p.sources){const key=s.originalId.trim().toLowerCase();groups.set(key,[...(groups.get(key)??[]),s.id]);}
 const retry=p.sources.filter(s=>s.class==="CREATOR"&&s.transcriptStatus!=="FULL").map(s=>({videoId:s.videoId,creator:s.creator,status:s.transcriptStatus}));
 return {sources:p.sources.length,distinctOriginals:groups.size,duplicateOriginals:[...groups.values()].filter(x=>x.length>1),measurements:p.measurements.length,gaps:p.gaps,retry,sourceAdmission:"SUPPLIED_RECEIPTS_ONLY"};
}
const refs=(raw:unknown,known:Set<string>,required=true):raw is string[]=>Array.isArray(raw)&&raw.length<=20&&(!required||raw.length>0)&&raw.every(x=>typeof x==="string"&&known.has(x))&&uniq(raw);
const fields=["regime","rates","bonds","techAI","oilWar","crossAsset","stockRadar","earnings","catalysts"] as const;
type Section={text:string;sourceIds:string[];status:"INTERPRETATION"|"UNKNOWN"};
export function validateDraft(raw:unknown,p:Packet){
 const d=obj(raw),s=obj(d.sections),known=new Set(p.sources.map(s=>s.id)),byId=new Map(p.sources.map(s=>[s.id,s]));
 if(d.version!==1||d.packetId!==p.id||d.asOf!==p.asOf||!str(d.headline,180)||!Array.isArray(d.gaps)||d.gaps.length>30||!d.gaps.every((x:unknown)=>str(x,400))||!Array.isArray(d.thesisUpdates)||d.thesisUpdates.length>30||!Array.isArray(d.creatorStories)||d.creatorStories.length>6||!Array.isArray(d.divergences)||d.divergences.length>15)throw Error("Invalid draft envelope");
 const section=(raw:unknown):Section=>{const x=obj(raw);if(!str(x.text,2200)||!["INTERPRETATION","UNKNOWN"].includes(x.status)||!refs(x.sourceIds,known,x.status!=="UNKNOWN")||x.status==="UNKNOWN"&&x.sourceIds.length!==0)throw Error("Invalid section");if(x.sourceIds.some((i:string)=>byId.get(i)?.transcriptStatus==="UNAVAILABLE"))throw Error("Metadata-only creator cannot ground synthesis");return {text:x.text,sourceIds:x.sourceIds,status:x.status};};
 const sections=Object.fromEntries(fields.map(k=>[k,section(s[k])]));
 const thesisUpdates=d.thesisUpdates.map((raw:unknown)=>{const x=obj(raw);if(!p.theses.some(t=>t.id===x.id)||!THESIS_STATES.includes(x.state)||!GAP_STATES.includes(x.gap)||!str(x.reason,600)||!str(x.countercase,600)||!str(x.nextTest,300)||!refs(x.sourceIds,known,x.state!=="UNRESOLVED")||x.sourceIds.some((i:string)=>byId.get(i)?.transcriptStatus==="UNAVAILABLE"))throw Error("Invalid thesis update");return {id:x.id,state:x.state,gap:x.gap,reason:x.reason,countercase:x.countercase,nextTest:x.nextTest,sourceIds:x.sourceIds};});if(!uniq(thesisUpdates.map((x:any)=>x.id)))throw Error("Duplicate thesis update");
 const divergences=d.divergences.map((raw:unknown)=>{const x=obj(raw);if(!str(x.event,240)||!str(x.expectation,400)||!str(x.reaction,400)||!str(x.explanation,600)||!str(x.countercase,600)||!str(x.invalidation,300)||!refs(x.sourceIds,known)||x.sourceIds.some((i:string)=>byId.get(i)?.transcriptStatus==="UNAVAILABLE"))throw Error("Invalid divergence");return {event:x.event,expectation:x.expectation,reaction:x.reaction,explanation:x.explanation,countercase:x.countercase,invalidation:x.invalidation,sourceIds:x.sourceIds};});
 const creatorStories=d.creatorStories.map((raw:unknown)=>{const x=obj(raw);if(!CREATORS.includes(x.creator)||!str(x.headline,180)||!str(x.hook,500)||!str(x.latestView,600)||!str(x.countercase,600)||!str(x.nextTest,300)||!Array.isArray(x.acts)||!x.acts.length||x.acts.length>6)throw Error("Invalid creator story");
 const acts=x.acts.map((r:unknown)=>{const a=obj(r);if(!str(a.title,150)||!str(a.text,1500)||!refs(a.sourceIds,known)||a.sourceIds.some((i:string)=>{const v=byId.get(i);return v?.class!=="CREATOR"||v.creator!==x.creator||v.transcriptStatus==="UNAVAILABLE";}))throw Error("Unattributed or mixed creator act");return {title:a.title,text:a.text,sourceIds:a.sourceIds};});
 let last=-Infinity;for(const a of acts){const times=a.sourceIds.map((i:string)=>Date.parse(byId.get(i)!.publishedAt!));const earliest=Math.min(...times);if(earliest<last)throw Error("Creator chronology reversed");last=earliest;}
 return {creator:x.creator,headline:x.headline,hook:x.hook,acts,latestView:x.latestView,countercase:x.countercase,nextTest:x.nextTest};});if(!uniq(creatorStories.map((x:any)=>x.creator)))throw Error("Duplicate creator story");
 return {version:1,policy:POLICY_VERSION,packetId:p.id,asOf:p.asOf,previousEditionId:p.previousEditionId,packetHash:packetHash(p),lane:p.lane,status:"DRAFT_REVIEW_REQUIRED",headline:d.headline,sections,thesisUpdates,divergences,creatorStories,gaps:[...new Set([...p.gaps,...d.gaps])],audit:packetAudit(p),sourceManifest:p.sources.map(({summary,rights,...s})=>s)};
}
