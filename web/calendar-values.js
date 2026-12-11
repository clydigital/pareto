import {CPI_RELEASE_FIELDS,cpiEventRef,readCpiReleases} from "./cpi-release.js";
// Exact monthly reference periods only. No date inference from a scheduled release.
// FRED current-vintage values and ALFRED date vintages are not exchange-timestamped releases.
export const calendarSpecs=[
 ["payroll",/employment situation|nonfarm payroll/i,"PAYEMS","chg","US_PAYROLLS","Nonfarm payroll change","thousands"],
 ["payroll",/employment situation|nonfarm payroll/i,"UNRATE","lin","US_UNEMPLOYMENT","Unemployment rate","percent"],
 ["cpi",/consumer price index|\bcpi\b/i,"CPIAUCSL","pch","US_CPI_MOM","Headline CPI MoM (SA)","percent"],
 ["cpi",/consumer price index|\bcpi\b/i,"CPILFESL","pch","US_CORE_CPI_MOM","Core CPI MoM (SA)","percent"],
 ["pce",/personal income and outlays|\bpce\b/i,"PCEPI","pch","US_PCE_MOM","Headline PCE MoM","percent"],
 ["pce",/personal income and outlays|\bpce\b/i,"PCEPILFE","pch","US_CORE_PCE_MOM","Core PCE MoM","percent"],
 ["jolts",/job openings|jolts/i,"JTSJOL","lin","US_JOB_OPENINGS","Job openings","thousands"],
 ["ppi",/producer price index|\bppi\b/i,"PPIFIS","pch","US_PPI_MOM","Final demand PPI MoM (SA)","percent"],
 ["retail",/retail sales|retail and food services/i,"RSAFS","pch","US_RETAIL_MOM","Retail and food services sales MoM (SA)","percent"],
 ["industry",/industrial production/i,"INDPRO","pch","US_IP_MOM","Industrial production MoM (SA)","percent"]
];
const months="January February March April May June July August September October November December".split(" ");
const day=t=>new Date(t).toISOString().slice(0,10);
export function monthlyReference(e){
 const m=(String(e.period??"")+" "+String(e.title??"")).match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d\d)\b/i);
 return m?m[2]+"-"+String(months.findIndex(x=>x.toLowerCase()===m[1].toLowerCase())+1).padStart(2,"0")+"-01":null;
}
const priorMonth=ref=>{const d=new Date(ref+"T00:00:00Z");d.setUTCMonth(d.getUTCMonth()-1);return day(+d);};
export function eventMetrics(e){const ref=monthlyReference(e);if(e.region!=="US"||!ref)return [];return calendarSpecs.filter(s=>s[1].test(e.title)).map(s=>({series:s[2],transform:s[3],id:s[4],label:s[5],unit:s[6],ref,prior:priorMonth(ref)}));}
export function etDate(t){return new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));}
export const vintageKey=(m,date)=>"calendar-vintage-"+m.series+"-"+m.transform+"-"+m.ref+"-"+date;
export function vintageJobs(events,now){
 const today=etDate(now),out=new Map();
 for(const e of events){const at=Date.parse(e.scheduledAt);if(!Number.isFinite(at)||at<now-14*86400000||at>now+8*86400000)continue;
  const release=etDate(at),before=day(Date.parse(release+"T00:00:00Z")-86400000),lastComplete=day(Date.parse(today+"T00:00:00Z")-86400000),pre=before<lastComplete?before:lastComplete;
  for(const m of eventMetrics(e))for(const date of [pre,...(release<today?[release]:[])]){const key=vintageKey(m,date);out.set(key,{...m,date,key});}
 }
 return [...out.values()];
}
const blsEquivalent={US_CPI_MOM:"CUSR0000SA0",US_CORE_CPI_MOM:"CUSR0000SA0L1E",US_PAYROLLS:"CES0000000001",US_UNEMPLOYMENT:"LNS14000000",US_PPI_MOM:"WPSFD4"};
function validObservation(r,m,asOf){
 if(!r||r.id!==m.id||r.unit!==m.unit||!Number.isFinite(r.value)||![m.ref,m.prior].includes(r.date)||typeof r.url!=="string"||(r.url!=="https://fred.stlouisfed.org/series/"+m.series&&(!blsEquivalent[m.id]||r.url!=="https://data.bls.gov/timeseries/"+blsEquivalent[m.id])))return false;
 return Number.isFinite(Date.parse(r.publishedAt))&&Date.parse(r.publishedAt)<=asOf;
}
function observationValue(r){return r?{value:r.value,at:r.publishedAt,referenceDate:r.date,source:r.source,url:r.url,basis:"CURRENT_VINTAGE"}:null;}
function vintageValue(rows,m,date,ref,now){
 const row=rows.find(x=>x&&x.key===vintageKey(m,date)&&x.date===date&&x.series===m.series&&x.transform===m.transform&&x.ref===m.ref&&Number.isFinite(Date.parse(x.retrievedAt))&&Date.parse(x.retrievedAt)<=now);
 const r=row?.observations?.find(x=>x.date===ref&&Number.isFinite(x.value));
 return r?{value:r.value,at:row.retrievedAt,referenceDate:ref,vintageDate:date,source:"ALFRED "+m.series+" as of "+date,url:"https://alfred.stlouisfed.org/series?seid="+m.series,basis:"DATE_VINTAGE"}:null;
}
// An official policy decision known by retrieval is not a timestamped first print.
// Preserve the original announcement and implementation clocks, even on browser readback.
function policyReadings(e,now){
 const p=e?.policyDecision,at=Date.parse(e?.scheduledAt),observed=Date.parse(p?.observedAt);
 if(!p||p.version!==1||p.basis!=="OFFICIAL_STATEMENT_AND_DIRECTIVE"||e.region!=="US"||!/fomc.*(?:rate|policy) decision/i.test(e.title??"")||e.unit!=="percent"||!Number.isFinite(at)||!Number.isFinite(observed)||at>observed||observed>now||Date.parse(p.scheduledAt)!==at||p.announcementDate!==etDate(at)||typeof p.effectiveDate!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(p.effectiveDate)||!Number.isFinite(Date.parse(p.effectiveDate))||day(Date.parse(p.effectiveDate))!==p.effectiveDate||p.effectiveDate<p.announcementDate||Date.parse(p.effectiveDate)-Date.parse(p.announcementDate)>3*86400000||!Number.isFinite(p.lower)||!Number.isFinite(p.upper)||p.lower<0||p.upper>20||p.lower>p.upper||p.upper-p.lower>1)return null;
 const prefix="https://www.federalreserve.gov/newsevents/pressreleases/monetary"+p.announcementDate.replaceAll("-","");
 if(p.statementUrl!==prefix+"a.htm"||p.implementationUrl!==prefix+"a1.htm")return null;
 return [["FED_UPPER","Announced target upper bound",p.upper],["FED_LOWER","Announced target lower bound",p.lower]].map(([id,label,value])=>({id,label,unit:"percent",ref:p.announcementDate,priorLatest:null,priorVintage:null,releaseValue:null,revisedPrior:null,latest:{value,at:p.observedAt,referenceDate:p.announcementDate,effectiveDate:p.effectiveDate,source:"Federal Reserve statement + implementation directive (observed by)",url:p.statementUrl,basis:"OFFICIAL_DECISION_OBSERVED_BY"}}));
}
function oldDateVintage(e,id,ref){const v=e.metricReadings?.find(r=>r.id===id&&r.ref===ref)?.dateVintage;return v?.basis==="DATE_VINTAGE"?v:null;}
export function attachCalendarValues(calendar,macro,observations=[],vintages=[],now=Date.now(),snapshotAt=now){
 const metrics=Array.isArray(macro?.metrics)?macro.metrics:[],events=(Array.isArray(calendar?.events)?calendar.events:[]).map(e=>{
 const policy=policyReadings(e,now);if(policy)return {...e,metricReadings:policy,status:e.firstActual?"RELEASED":"OBSERVED"};
 const specs=eventMetrics(e);if(!specs.length)return e;
 const at=Date.parse(e.scheduledAt),release=etDate(at),before=day(Date.parse(release+"T00:00:00Z")-86400000),today=etDate(now),complete=day(Date.parse(today+"T00:00:00Z")-86400000),pre=before<complete?before:complete;
 const archived=readCpiReleases(macro?.cpiReleases,now).find(r=>r.ref===cpiEventRef(e)&&Date.parse(r.scheduledAt)===at);
 const readings=specs.map(m=>{
 const old=Array.isArray(e.metricReadings)?e.metricReadings.find(r=>r.id===m.id&&r.ref===m.ref):null;
 const fallback=metrics.filter(x=>x.id===m.id&&x.unit===m.unit).map(x=>({...x,publishedAt:new Date(snapshotAt).toISOString()}));
 const rows=[...observations,...fallback].filter(r=>validObservation(r,m,now)).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 const latest=at<=now?observationValue(rows.find(r=>r.date===m.ref&&Date.parse(r.publishedAt)>=at))??old?.latest??null:null;
 const priorLatest=observationValue(rows.find(r=>r.date===m.prior))??old?.priorLatest??null;
 const priorVintage=vintageValue(vintages,m,pre,m.prior,now)??old?.priorVintage??null;
 const releaseValue=release<today?vintageValue(vintages,m,release,m.ref,now)??old?.releaseValue??null:null;
 const revisedPrior=release<today?vintageValue(vintages,m,release,m.prior,now)??old?.revisedPrior??null:null;
 return {id:m.id,label:m.label,unit:m.unit,ref:m.ref,priorLatest,priorVintage,releaseValue,revisedPrior,latest};
 });
 if(archived){
  for(const [id,label,key] of CPI_RELEASE_FIELDS){
   const official=archived[key]===null?null:{value:archived[key],at:archived.observedAt,referenceDate:archived.ref,source:"BLS archived original CPI release (observed by)",url:archived.url,basis:"DATED_BLS_RELEASE_ARCHIVE"};
   const existing=readings.find(r=>r.id===id);
   if(existing){existing.dateVintage=existing.releaseValue?.basis==="DATE_VINTAGE"?existing.releaseValue:oldDateVintage(e,existing.id,existing.ref);existing.releaseValue=official;existing.officialReleaseStatus=official?"VERIFIED_ARCHIVE":"COMPARATOR_UNAVAILABLE";}
   else readings.push({id,label,unit:"percent",ref:archived.ref,priorLatest:null,priorVintage:null,releaseValue:official,revisedPrior:null,latest:null,officialReleaseStatus:official?"VERIFIED_ARCHIVE":"COMPARATOR_UNAVAILABLE"});
  }
 }
 return {...e,metricReadings:readings,status:e.firstActual?"RELEASED":at>now?"UPCOMING":readings.some(r=>r.releaseValue||r.latest)?"OBSERVED":"AWAITING_ACTUAL"};
 });
 return {events,upcoming:events.filter(e=>e.status==="UPCOMING"),released:events.filter(e=>["RELEASED","OBSERVED"].includes(e.status)),awaiting:events.filter(e=>e.status==="AWAITING_ACTUAL")};
}
