import {splitAttention} from "./attention-findings.js";
// The public build contains this reader, never private report data.
const lanes=new Set(["MACRO","AI16","CREATOR","INVESTIGATION","EVENTS"]);
const statuses=new Set(["PARTIAL","RECOVERED","LIMITED","COMPLETE","UNAVAILABLE"]);
const bounded=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
const marker=/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const doc=/^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{10,150}\/edit$/;
export function readReportIndex(input,now=Date.now(),display=false){
 if(!Array.isArray(input)||input.length>25)throw Error("Invalid report index");
 const seen=new Set();
 return input.map(r=>{
  if(!r||!lanes.has(r.lane)||!statuses.has(r.status)||typeof r.marker!=="string"||!marker.test(r.marker)||seen.has(r.marker)||
    typeof r.report_day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.report_day)||!Number.isFinite(Date.parse(r.report_day))||
    new Date(Date.parse(r.report_day)).toISOString().slice(0,10)!==r.report_day||r.report_day>new Date(now+8*3600000).toISOString().slice(0,10)||!bounded(r.title,200)||!bounded(r.summary,1200)||!bounded(r.limitations,1200)||(!display&&(typeof r.report_url!=="string"||!doc.test(r.report_url))))
     throw Error("Invalid report pointer");
  seen.add(r.marker);
  const report={lane:r.lane,status:r.status,marker:r.marker,report_day:r.report_day,title:r.title,summary:r.summary,limitations:r.limitations,report_url:display?null:r.report_url,...(display&&bounded(r.body,100000)?{body:r.body}:{})};
  const logged=display?r.report_logged_at:r.created_at,t=Date.parse(logged);
  // Logged time is the archive-index creation clock, never event or analysis time.
  if(typeof logged==="string"&&Number.isFinite(t)&&t<=now)report.loggedAt=new Date(t).toISOString();
  if(display&&report.body){const a=splitAttention(report.body,now);report.body=a.body;report.attention_findings=a.findings;report.attention_validation=a.validation;report.industry_review=a.industry_review??null;report.industry_validation=a.industry_validation??"ABSENT";report.gap_review=a.gap_review??null;report.gap_validation=a.gap_validation??"ABSENT";report.ideas_today=a.ideas_today??null;report.ideas_validation=a.ideas_validation??"ABSENT";report.hotpicks_v2=a.hotpicks_v2??null;report.hotpicks_validation=a.hotpicks_validation??"ABSENT";}
  if(r.review_candidates===undefined)return report;
  const raw=r.review_candidates;
  const parsed=Array.isArray(raw)&&raw.length<=8?raw.map(x=>parseReview(x,now)).filter(Boolean):[];
  const keys=new Set(parsed.map(x=>x.kind+"|"+x.instrument+"|"+x.horizon));
  const valid=Array.isArray(raw)&&raw.length<=8&&parsed.length===raw.length&&keys.size===parsed.length;
  return {...report,review_candidates:valid?parsed:[],review_validation:valid?"VALID":"INVALID"};

 });
}

export function compareReportLog(a,b){
 return b.report_day.localeCompare(a.report_day)||(Date.parse(b.loggedAt)||0)-(Date.parse(a.loggedAt)||0)||a.marker.localeCompare(b.marker);
}
const marketProxies={SPX:"SPY",NDX:"QQQ",SEMIS:"SMH",XAUUSD:"GLD",USDJPY:null,EURUSD:null};
const marketNames={SPX:"S&P 500",NDX:"Nasdaq 100",SEMIS:"Semiconductors",XAUUSD:"Gold",USDJPY:"USD/JPY",EURUSD:"EUR/USD"};
// Explicit Bursa issuer scope: numeric exchange codes, never US aliases.
export const MY_EQUITY_CODES=Object.freeze({"MY:5347":"TENAGA","MY:6742":"YTLPOWR","MY:5141":"DAYANG"});
export const equityReviewIdentity=x=>typeof x==="string"&&(/^US:[A-Z][A-Z0-9.-]{0,15}$/.test(x)&&!["US:TNB","US:TENAGA","US:YTLPOWR","US:YTLPOWER","US:DAYANG","US:XAUUSD"].includes(x)||Object.hasOwn(MY_EQUITY_CODES,x));
const horizons=new Set(["1–5 sessions","2–6 weeks","3–6 months"]);
const stances=new Set(["CAUTION","MIXED","RECOVERY_TEST","STRENGTH_TEST","FINANCING_REVIEW","FUNDAMENTAL_REVIEW"]);
const stamp=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(x)?Date.parse(x):NaN;
// Optional renewable research sensitivity, never an approved valuation.
export function parseBursaSensitivity(v,asOf){
 const keys=["version","method","fiscalYear","filingPeriod","filingDate","fyEps","priorEps","currentEps","forecastDate","forecastSource","filingSource","cases","cashEvidence","limitations"];
 const day=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(Date.parse(x)).toISOString().slice(0,10)===x;
 const url=x=>{try{const u=new URL(x);return typeof x==="string"&&x.length<=500&&u.protocol==="https:"&&!u.username&&!u.password&&!u.search&&!u.hash&&!["localhost","127.0.0.1"].includes(u.hostname)&&!/(google|notion|eodhd|supabase)/i.test(u.hostname);}catch{return false;}};
 const eps=x=>Number.isFinite(x)&&Math.abs(x)<=100;
 if(!v||typeof v!=="object"||Array.isArray(v)||Object.keys(v).some(k=>!keys.includes(k))||v.version!==1||!["EPS_PE","DIVIDEND_YIELD"].includes(v.method)||!/^FY20[0-9]{2}$/.test(v.fiscalYear??"")||!bounded(v.filingPeriod,60)||!day(v.filingDate)||!day(v.forecastDate)||Date.parse(v.filingDate)>asOf||Date.parse(v.forecastDate)>asOf||!url(v.filingSource)||!url(v.forecastSource)||![v.fyEps,v.priorEps,v.currentEps].every(eps)||!bounded(v.cashEvidence,500)||!bounded(v.limitations,500)||!Array.isArray(v.cases)||v.cases.length!==3)return null;
 const cases=[];
 for(const c of v.cases){
  if(!c||!Number.isFinite(c.eps)||c.eps<=0||c.eps>100)return null;
  if(v.method==="EPS_PE"){
   if(Object.keys(c).some(k=>!["eps","pe"].includes(k))||!Number.isFinite(c.pe)||c.pe<1||c.pe>100)return null;
   cases.push({eps:c.eps,pe:c.pe});
  }else{
   if(Object.keys(c).some(k=>!["eps","payout","yield"].includes(k))||!Number.isFinite(c.payout)||c.payout<=0||c.payout>1||!Number.isFinite(c.yield)||c.yield<.005||c.yield>.30)return null;
   cases.push({eps:c.eps,payout:c.payout,yield:c.yield});
  }
 }
 const levels=cases.map(c=>v.method==="EPS_PE"?c.eps*c.pe:c.eps*c.payout/c.yield);
 if(levels[0]>levels[1]||levels[1]>levels[2])return null;
 return {version:1,method:v.method,fiscalYear:v.fiscalYear,filingPeriod:v.filingPeriod,filingDate:v.filingDate,fyEps:v.fyEps,priorEps:v.priorEps,currentEps:v.currentEps,forecastDate:v.forecastDate,forecastSource:v.forecastSource,filingSource:v.filingSource,cases,cashEvidence:v.cashEvidence,limitations:v.limitations};
}
function parseReview(x,now){
 if(!x||!["MARKET","EQUITY"].includes(x.kind)||typeof x.instrument!=="string"||
   (x.kind==="MARKET"?!Object.hasOwn(marketProxies,x.instrument):!equityReviewIdentity(x.instrument))||
   !horizons.has(x.horizon)||!stances.has(x.stance)||!["LOW","MEDIUM"].includes(x.confidence)||
   !bounded(x.observation,120)||!bounded(x.thesis,500)||!bounded(x.countercase,500)||!bounded(x.trigger,500)||!bounded(x.limitations,500))return null;
 const as=stamp(x.asOf),by=stamp(x.reviewBy);
 if(!Number.isFinite(as)||!Number.isFinite(by)||!Number.isFinite(now)||as>now||by<=as||by-as>7*86400000)return null;
 const bursa=x.kind==="EQUITY"&&Object.hasOwn(MY_EQUITY_CODES,x.instrument)&&x.horizon==="3–6 months";
 const sensitivity=bursa&&x.bursaSensitivity!==undefined?parseBursaSensitivity(x.bursaSensitivity,as):null;
 return {kind:x.kind,instrument:x.instrument,horizon:x.horizon,stance:x.stance,confidence:x.confidence,observation:x.observation,thesis:x.thesis,countercase:x.countercase,trigger:x.trigger,limitations:x.limitations,asOf:x.asOf,reviewBy:x.reviewBy,...(bursa?{bursaSensitivity:sensitivity,bursaSensitivityState:sensitivity?"VALID":x.bursaSensitivity===undefined?"ABSENT":"INVALID"}:{})};
}
function technicalRead(c,s,now){
 if(c.kind==="EQUITY"&&Object.hasOwn(MY_EQUITY_CODES,c.instrument))return {state:"UNAVAILABLE",label:MY_EQUITY_CODES[c.instrument]+" · Bursa native history not connected; fundamental review only"};
 const proxy=c.kind==="MARKET"?marketProxies[c.instrument]:c.instrument.slice(3);
 if(!proxy)return {state:"UNAVAILABLE",label:"Exact technical series not connected"};
 const age=now-Date.parse(s.generatedAt);
 if(!Number.isFinite(age)||age<0||age>86400000)return {state:"UNAVAILABLE",label:"Market snapshot stale or unavailable"};
 const row=Array.isArray(s.rows)?s.rows.find(r=>r.symbol===proxy):null;
 if(!row||row.status!=="INDICATIVE"||!row.session||row.session!==s.expectedSession)return {state:"UNAVAILABLE",label:proxy+" completed-session history unavailable"};
 const bands=Array.isArray(row.scan?.observations)?row.scan.observations:[];
 const ready=[50,200].every(n=>bands.some(b=>b.frame==="D"&&b.period===n&&b.warmup==="READY"));
 if(!ready)return {state:"UNAVAILABLE",label:proxy+" 50D/200D EMA history not ready"};
 return {state:"INDICATIVE",label:proxy+" 50D/200D EMA context available · "+row.session+"; review trigger not evaluated"};
}
export function reviewQueueState(reports,snapshot,now=Date.now()){
 const all=reports.filter(r=>r.status!=="UNAVAILABLE"&&r.review_validation==="VALID").flatMap(r=>(r.review_candidates??[]).map(c=>({...c,marker:r.marker,report_url:r.report_url,report_day:r.report_day,report_status:r.status})));
 const groups=new Map();
 for(const c of all){const k=c.kind+"|"+c.instrument+"|"+c.horizon;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 const conflicts=[];
 const reviews=[...groups.values()].flatMap(items=>{
  // A review copied verbatim into another report is not a contradictory judgment.
  // Compare exact parsed judgment fields, excluding only publication metadata.
  const signature=x=>{const {marker,report_url,report_day,report_status,...judgment}=x;return JSON.stringify(judgment);};
  items.sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)||b.report_day.localeCompare(a.report_day)||a.marker.localeCompare(b.marker));
  const c=items[0],conflict=items.some(x=>x!==c&&Date.parse(x.asOf)===Date.parse(c.asOf)&&signature(x)!==signature(c));
  if(conflict){conflicts.push({kind:c.kind,instrument:c.instrument,horizon:c.horizon,asOf:c.asOf,markers:[...new Set(items.filter(x=>Date.parse(x.asOf)===Date.parse(c.asOf)).map(x=>x.marker))].sort()});return [];}
  return [{...c,label:c.kind==="MARKET"?marketNames[c.instrument]:MY_EQUITY_CODES[c.instrument]??c.instrument.slice(3),status:Date.parse(c.reviewBy)<=now?"REVIEW_DUE":"DRAFT",technical:technicalRead(c,snapshot,now)}];
 }).sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf));
 return {reviews,conflicts,invalidReports:reports.filter(r=>r.review_validation==="INVALID").map(r=>r.marker)};
}
export function reviewQueue(reports,snapshot,now=Date.now()){return reviewQueueState(reports,snapshot,now).reviews;}

// Bounded per-reader, in-memory transport fallback. A successful empty response
// clears previous data; a failed read retains only the last accepted response.
export function createReadCache(clock=()=>new Date().toISOString()){
 const cache=new Map(),sequence=new Map();
 return async function(key,load,accept=Array.isArray){
  const seq=(sequence.get(key)??0)+1;sequence.set(key,seq);
  try{
   const data=await load();if(!accept(data))throw Error("Invalid response shape");
   const checkedAt=clock();
   if(sequence.get(key)===seq)cache.set(key,{data,lastSuccess:checkedAt});
   return {data,state:"READABLE",checkedAt,lastSuccess:checkedAt};
  }catch{
   const prior=cache.get(key),checkedAt=clock();
   return prior?{...prior,state:"RETAINED",checkedAt}:{data:null,state:"UNAVAILABLE",checkedAt,lastSuccess:null};
  }
 };
}

// Expected research deliveries, distinct from scheduler execution. MYT has no DST.
// Historical slots retained for the pre-cutover audit. Any cadence change
// must update this contract and its fixture; no missing-report inference before cutover.
export const RESEARCH_DELIVERY_CADENCE=Object.freeze([
 {lane:"EVENTS",label:"Material Events",prefix:"ME",times:["07:35","19:35"]},
 {lane:"AI16",label:"AI Bubble Regime",prefix:"AI16",times:["08:00"]},
 {lane:"CREATOR",label:"Creator Intelligence",prefix:"CMI",times:["08:25","14:25","20:25"]},
 {lane:"MACRO",label:"MacroPulse",prefix:"MP",times:["11:35","14:55","20:55"]},
 {lane:"INVESTIGATION",label:"Pareto Investigation",prefix:"BRI",times:["12:05","15:25","21:25"]}
]);
const researchDay=86400000,researchOffset=8*3600000,researchGrace=90*60000,researchCutover=Date.parse("2026-12-10T00:00:00+08:00");
export function expectedResearchDeliveries(now=Date.now()){
 if(!Number.isFinite(now)||now<researchCutover)return [];
 const today=Math.floor((now+researchOffset)/researchDay)*researchDay;
 const slots=[];
 for(const delta of [-2,-1,0]){
  const local=new Date(today+delta*researchDay),day=local.toISOString().slice(0,10),weekday=local.getUTCDay();
  for(const {lane,label,prefix,times} of RESEARCH_DELIVERY_CADENCE)for(const time of (day<"2026-12-17"?times:({
    CREATOR:["08:25"],
    MACRO:weekday===0?[]:weekday===6?["09:40"]:["09:40","20:55"],
    INVESTIGATION:weekday===6?["09:45"]:weekday<=1?["21:25"]:["09:45","21:25"]
   }[lane]??times))){
   // AI16 was paused after the 22 Dec slot; retain all historical expectations.
   if(lane==="AI16"&&day>="2026-12-23")continue;
   // Events has Mon-Fri both, Sat AM and Sun PM (saved weekly BYSETPOS).
   if(lane==="EVENTS"&&(weekday===6&&time==="19:35"||weekday===0&&time==="07:35"))continue;
   // Balanced Work cadence effective 12 Dec MYT; do not erase earlier misses.
   if(day>="2026-12-12"&&day<"2026-12-17"){
    if(lane==="MACRO"&&(time==="14:55"||weekday===0||weekday===6&&time!=="11:35"))continue;
    if(lane==="INVESTIGATION"&&(time==="15:25"||weekday===6||weekday===0&&time!=="21:25"))continue;
   }
   const at=Date.parse(day+"T"+time+":00+08:00");
   if(at<researchCutover||at+researchGrace>now||at+researchGrace<=now-researchDay)continue;
   slots.push({lane,label,day,time,at,marker:prefix+"-"+day.replaceAll("-","")+"-"+time.replace(":","")});
  }
 }
 return slots.sort((a,b)=>b.at-a.at);
}
export function researchDeliveryKeys(slots){
 return slots.flatMap(x=>[x.marker,x.marker+"-R1"].map(m=>"report:"+m));
}
export function researchDeliveryAudit(slots,raw,readerState,now=Date.now()){
 const expected=new Set(researchDeliveryKeys(slots)),seen=new Set();
 let invalid=!Array.isArray(raw)||raw.length>expected.size;
 const accepted=new Map();
 if(!invalid)for(const r of raw){
  const p=r?.payload,t=Date.parse(r?.report_logged_at);
  if(!expected.has(r?.key)||seen.has(r.key)||r.key!=="report:"+p?.marker||!lanes.has(p?.lane)||!statuses.has(p?.status)||!Number.isFinite(t)||t>now){invalid=true;break;}
  seen.add(r.key);accepted.set(p.marker,{lane:p.lane,day:p.report_day,status:p.status,loggedAt:r.report_logged_at});
 }
 const readable=readerState==="READABLE"&&!invalid;
 const rows=slots.map(x=>{
  const primary=accepted.get(x.marker),recovery=accepted.get(x.marker+"-R1");
  const p=primary??recovery;
  const valid=p&&p.lane===x.lane&&p.day===x.day&&Date.parse(p.loggedAt)>=x.at-15*60000;
  const state=!readable?"READ_UNVERIFIED":!p?"NO_MATCHING_REPORT":!valid||primary&&recovery?"RECEIPT_CONFLICT":p.status==="UNAVAILABLE"?"DELIVERED_UNAVAILABLE":recovery||p.status==="RECOVERED"?"RECOVERED_REPORT":Date.parse(p.loggedAt)>x.at+researchGrace?"DELIVERED_LATE":"DELIVERED";
  return {...x,state,reportMarker:readable&&valid?(primary?x.marker:x.marker+"-R1"):null,loggedAt:readable&&valid?p.loggedAt:null,reportStatus:readable&&valid?p.status:null};
 });
 return {version:1,checkedAt:new Date(now).toISOString(),state:readable?"READABLE":"UNVERIFIED",rows,expected:rows.length,delivered:rows.filter(x=>["DELIVERED","DELIVERED_LATE","RECOVERED_REPORT","DELIVERED_UNAVAILABLE"].includes(x.state)).length,missing:rows.filter(x=>x.state==="NO_MATCHING_REPORT").length,unverified:rows.filter(x=>["READ_UNVERIFIED","RECEIPT_CONFLICT"].includes(x.state)).length};
}
