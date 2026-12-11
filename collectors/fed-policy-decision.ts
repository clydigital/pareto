import {boundedText} from "./official-sources.ts";
import {etDate} from "../web/calendar-values.js";
const months="January February March April May June July August September October November December".split(" ");
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const date=(m:string,d:string,y:string)=>{const n=months.findIndex(x=>x.toLowerCase()===m.toLowerCase())+1,k=y+"-"+String(n).padStart(2,"0")+"-"+String(Number(d)).padStart(2,"0");return n&&Number.isFinite(Date.parse(k))&&new Date(Date.parse(k)).toISOString().slice(0,10)===k?k:null;};
const validDay=(s:unknown):s is string=>typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(Date.parse(s)).toISOString().slice(0,10)===s;
const stamp=(s:unknown)=>typeof s==="string"?Date.parse(s):NaN;
const base="https://www.federalreserve.gov/newsevents/pressreleases/monetary";
export const fedStatementUrl=(d:string)=>base+d.replaceAll("-","")+"a.htm";
export const fedImplementationUrl=(d:string)=>base+d.replaceAll("-","")+"a1.htm";
// One explicit official decision, not a yield, primary-credit, IORB or EFFR observation.
export function fedDecisionEvent(e:any){
 return e?.region==="US"&&typeof e.title==="string"&&/fomc.*(?:rate|policy) decision/i.test(e.title)&&Number.isFinite(stamp(e.scheduledAt));
}
function clean(raw:string){
 if(raw.length>500000||/<!ENTITY/i.test(raw))throw Error("Invalid Fed HTML");
 return raw.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]+>/g," ").replace(/&(?:nbsp|thinsp|ensp|emsp);|&#(?:160|8239);/gi," ").replace(/&(?:ndash|mdash|minus);|&#(?:8211|8212);/gi,"-").replace(/[\u2010-\u2015\u2212]/g,"-").replace(/[¼½¾]/g,x=>({"¼":"-1/4","½":"-1/2","¾":"-3/4"}[x]!)).replace(/&(?:frac14|frac12|frac34);/g,x=>({"&frac14;":"-1/4","&frac12;":"-1/2","&frac34;":"-3/4"}[x]!)).replace(/\s+/g," ").trim();
}
const numberPattern=String.raw`\d{1,2}(?:\.\d+|[ -]\d+/\d+)?`;
function rate(s:string){
 const m=s.match(/^(\d+)[ -](\d+)\/(\d+)$/);return m?Number(m[1])+Number(m[2])/Number(m[3]):Number(s);
}
const range=(s:string,re:RegExp)=>{
 const matches=[...s.matchAll(re)];if(matches.length!==1)throw Error("Ambiguous or missing target range");
 const lower=rate(matches[0][1]),upper=rate(matches[0][2]);if(!Number.isFinite(lower)||!Number.isFinite(upper)||lower<0||upper>20||lower>upper||upper-lower>1)throw Error("Invalid target range");
 return {lower,upper};
};
export type FedDecision={version:1;announcementDate:string;effectiveDate:string;scheduledAt:string;observedAt:string;lower:number;upper:number;statementUrl:string;implementationUrl:string;basis:"OFFICIAL_STATEMENT_AND_DIRECTIVE"};
export function parseFedDecision(statement:string,implementation:string,e:any,now:Date):FedDecision{
 if(!fedDecisionEvent(e)||stamp(e.scheduledAt)>+now)throw Error("Not an elapsed FOMC decision");
 const announcementDate=etDate(stamp(e.scheduledAt)),a=clean(statement),b=clean(implementation);
 const month=months[Number(announcementDate.slice(5,7))-1],d=Number(announcementDate.slice(8,10)),y=announcementDate.slice(0,4);
 const heading=new RegExp("Implementation Note issued "+month+" 0?"+d+", "+y,"i");
 const statementDate=new RegExp(month+" 0?"+d+", "+y,"i");
 if(!/Federal Reserve issues FOMC statement/i.test(a)||!statementDate.test(a)||!heading.test(b)||!/Decisions Regarding Monetary Policy Implementation/i.test(b))throw Error("Release identity mismatch");
 const target=range(a,new RegExp("Committee decided to (?:raise|lower|maintain) the target range for the federal funds rate (?:by [^.!?]{1,80}? to|at|to) ("+numberPattern+") to ("+numberPattern+") percent","gi"));
 const directive=b.match(/Effective ([A-Za-z]+) (\d{1,2}), (\d{4}), the Federal Open Market Committee directs the Desk to:/i);
 if(!directive)throw Error("Missing effective policy directive");
 const effectiveDate=date(directive[1],directive[2],directive[3]);
 if(!effectiveDate||effectiveDate<announcementDate||Date.parse(effectiveDate)-Date.parse(announcementDate)>3*86400000)throw Error("Unexpected effective date");
 const implemented=range(b.slice(b.indexOf(directive[0])+directive[0].length),new RegExp("maintain the federal funds rate in a target range of ("+numberPattern+") to ("+numberPattern+") percent","gi"));
 if(implemented.lower!==target.lower||implemented.upper!==target.upper)throw Error("Statement/directive conflict");
 return {version:1,announcementDate,effectiveDate,scheduledAt:new Date(stamp(e.scheduledAt)).toISOString(),observedAt:now.toISOString(),...target,statementUrl:fedStatementUrl(announcementDate),implementationUrl:fedImplementationUrl(announcementDate),basis:"OFFICIAL_STATEMENT_AND_DIRECTIVE"};
}
export function readFedDecision(raw:unknown,now:Date):FedDecision|null{
 const d=obj(raw),a=stamp(d.scheduledAt),o=stamp(d.observedAt);
 if(d.version!==1||d.basis!=="OFFICIAL_STATEMENT_AND_DIRECTIVE"||!validDay(d.announcementDate)||!validDay(d.effectiveDate)||!Number.isFinite(a)||!Number.isFinite(o)||a>o||o>+now||etDate(a)!==d.announcementDate||d.effectiveDate<d.announcementDate||Date.parse(d.effectiveDate)-Date.parse(d.announcementDate)>3*86400000||typeof d.lower!=="number"||typeof d.upper!=="number"||!Number.isFinite(d.lower)||!Number.isFinite(d.upper)||d.lower<0||d.upper>20||d.lower>d.upper||d.upper-d.lower>1||d.statementUrl!==fedStatementUrl(d.announcementDate)||d.implementationUrl!==fedImplementationUrl(d.announcementDate))return null;
 return {version:1,announcementDate:d.announcementDate,effectiveDate:d.effectiveDate,scheduledAt:d.scheduledAt,observedAt:d.observedAt,lower:d.lower,upper:d.upper,statementUrl:d.statementUrl,implementationUrl:d.implementationUrl,basis:"OFFICIAL_STATEMENT_AND_DIRECTIVE"};
}
export async function fetchFedDecision(e:any,transport:typeof fetch,clock=()=>new Date()){
 if(!fedDecisionEvent(e)||stamp(e.scheduledAt)>+clock())throw Error("Decision not due");
 const d=etDate(stamp(e.scheduledAt));
 const [statement,implementation]=await Promise.all([boundedText(new URL(fedStatementUrl(d)),transport,{accept:"text/html"},500000,undefined,10000),boundedText(new URL(fedImplementationUrl(d)),transport,{accept:"text/html"},500000,undefined,10000)]);
 return parseFedDecision(statement,implementation,e,clock());
}

// Reuse the already collected official RSS feed for decisions beyond the
// dated calendar bootstrap. No extra feed polling or invented release clock.
export function fedDecisionCandidates(calendar:any[],cache:any,now:Date){
 const candidates=new Map<string,any>();
 for(const e of calendar)if(fedDecisionEvent(e)&&stamp(e.scheduledAt)<=+now&&+now-stamp(e.scheduledAt)<=14*86400000)candidates.set(etDate(stamp(e.scheduledAt)),e);
 const feed=cache?.keylessMacro?.version===1?cache.keylessMacro.sources?.fedPolicy:null;
 const checked=stamp(feed?.successAt);
 if(Number.isFinite(checked)&&checked<=+now&&+now-checked<=48*3600000&&Array.isArray(feed?.value)){
  for(const r of feed.value.slice(0,25)){
   const at=stamp(r?.publishedAt);
   if(!Number.isFinite(at)||at>checked||at>+now||+now-at>14*86400000||!/^Federal Reserve issues FOMC statement$/i.test(r?.title??""))continue;
   const d=etDate(at);if(r.url!==fedStatementUrl(d)||candidates.has(d))continue;
   candidates.set(d,{region:"US",title:"FOMC rate decision",scheduledAt:new Date(at).toISOString()});
  }
 }
 return [...candidates.values()].sort((a,b)=>stamp(b.scheduledAt)-stamp(a.scheduledAt));
}
