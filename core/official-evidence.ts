import {readCpiReleases} from "../web/cpi-release.js";
import {fedDecisionEvent,readFedDecision} from "../collectors/fed-policy-decision.ts";
import {unpackObservationValue} from "../collectors/official-observation-packing.ts";
import {SEC_FACT_ISSUERS} from "../collectors/sec-companyfacts.ts";
import {BLS_DIRECT} from "../collectors/bls-direct.ts";
import {MY_CYCLE_SPECS} from "../collectors/malaysia-cycle.ts";
import {petroleumSpecs} from "../collectors/eia-weekly.ts";
import {FRED_SERIES,cotSummary,parseCot,type Observation} from "../collectors/official-sources.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
function dedupeCalendar(events:any[],now:Date){
 const valid=events.filter(e=>e&&typeof e.title==="string"&&e.title.trim()&&typeof e.scheduledAt==="string"&&Number.isFinite(Date.parse(e.scheduledAt))&&typeof e.scheduleCheckedAt==="string"&&Number.isFinite(Date.parse(e.scheduleCheckedAt))&&Date.parse(e.scheduleCheckedAt)<=+now&&typeof e.region==="string");
 const valueBearing=(e:any)=>!!readFedDecision(e.policyDecision,now)||(Array.isArray(e.releases)&&e.releases.length>0)||(Array.isArray(e.forecasts)&&e.forecasts.length>0);
 const out:any[]=[];
 for(const e of valid.sort((a,b)=>Number(valueBearing(b))-Number(valueBearing(a))||Date.parse(b.scheduleCheckedAt)-Date.parse(a.scheduleCheckedAt))){
  const p=out.find(p=>p.region===e.region&&Date.parse(p.scheduledAt)===Date.parse(e.scheduledAt)&&(p.title===e.title||p.title.startsWith(e.title+" for ")||e.title.startsWith(p.title+" for ")));
  if(!p){out.push({...e});continue;}
  // Do not discard independently recorded vintages with potentially conflicting values.
  if(valueBearing(p)&&valueBearing(e)){out.push({...e});continue;}
  if(Date.parse(e.scheduleCheckedAt)>Date.parse(p.scheduleCheckedAt)){p.scheduleCheckedAt=e.scheduleCheckedAt;p.scheduleUrl=e.scheduleUrl;}
 }
 return out.slice(0,500);
}
export function mergeOfficial(macro:unknown,calendar:unknown,intel:unknown,cache:unknown,now:Date){
 const c=obj(cache),entries=c.version===1?obj(c.entries):{},m=obj(macro),cal=obj(calendar),i=obj(intel);
 const get=(id:string)=>{const e=obj(entries[id]);return typeof e.checkedAt==="string"&&Number.isFinite(Date.parse(e.checkedAt))&&Date.parse(e.checkedAt)<=+now?unpackObservationValue(e.value):null;};
 const observations=FRED_SERIES.flatMap(s=>{const v=get(s[0]);return Array.isArray(v)?v.filter(x=>obj(x).id===s[1]&&obj(x).unit===s[2]):[];});
 for(const [key,id] of [...["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"].map(id=>["treasury-real",id]),["jgb2y","JP02Y"],["de2y","DE02Y"],["boj-policy","BOJ_POLICY"],["jp-cpi","JP_CPI_YOY"]]){const v=get(key);if(Array.isArray(v))observations.push(...v.filter(x=>obj(x).id===id&&obj(x).unit==="percent"));}
 for(const [key,ids] of [["my-fx",["MY_USDMYR_BNM","MY_SGDMYR_BNM"]],["my-cpi",["MY_CPI_MOM","MY_CPI_YOY"]],["my-labour",["MY_UNEMPLOYMENT","MY_LABOUR_PARTICIPATION","MY_EMPLOYED"]],["eia-weekly",petroleumSpecs.map(s=>s[0])]] as const){const v=get(key);if(Array.isArray(v))observations.push(...v.filter(x=>ids.includes(obj(x).id)));}
 // BLS fills gaps only: preserve existing FRED source identity when the same metric/period exists.
 for(const kind of ["mei","ipi"]){const rows=get("my-cycle-"+kind);if(Array.isArray(rows))observations.push(...rows.filter(r=>MY_CYCLE_SPECS.some(s=>s[0]===obj(r).id&&s[2]===obj(r).unit)&&obj(r).url==="https://open.dosm.gov.my/data-catalogue/"+(kind==="mei"?"economic_indicators":"ipi")));}
 const known=new Set(observations.map(r=>obj(r).id+"|"+obj(r).date));
 // WPSR original stock changes have precedence for the same period.
 const apiStocks=get("eia-stocks-api");
 if(Array.isArray(apiStocks))for(const r of apiStocks){const x=obj(r),key=x.id+"|"+x.date;if(!known.has(key)&&petroleumSpecs.some(spec=>spec[0]===x.id&&spec[2]===x.unit&&spec[0]!=="EIA_PRODUCT_SUPPLIED_4W")){observations.push(r);known.add(key);}}
 for(const [series,specs] of Object.entries(BLS_DIRECT)){const rows=get("bls-direct-"+series);if(Array.isArray(rows))for(const r of rows){const x=obj(r),key=x.id+"|"+x.date;if(!known.has(key)&&specs.some(s=>s[0]===x.id&&s[1]===x.unit)&&x.url==="https://data.bls.gov/timeseries/"+series){observations.push(r);known.add(key);}}}
 const fedDecision=readFedDecision(get("fed-policy-decision"),now);
 const cpiReleases=readCpiReleases(get("bls-cpi-archive"),+now);
 const companies=Object.keys(SEC_FACT_ISSUERS).flatMap(s=>{const x=get("sec-facts-"+s);return obj(x).id==="US:"+s&&Array.isArray(obj(x).metrics)?[x]:[];});
 const twse=get("twse-revenue-2330");if(obj(twse).id==="TW:2330"&&Array.isArray(obj(twse).metrics))companies.push(twse);
 const treasury=obj(get("treasury")),old=obj(m.nominal);
 const newest=(x:any)=>Array.isArray(x.payload)?String(x.payload.at(-1)?.date??""):"";
 const nominal=treasury.provider==="US Treasury"&&newest(treasury)>=newest(old)?treasury:m.nominal;
 // On duplicate calendar ID, retain existing forecasts and actuals, but adopt a newly checked schedule.
 const events=new Map<string,any>();for(const e of Array.isArray(cal.events)?cal.events:[]){if(typeof e?.id==="string")events.set(e.id,e);}
 const schedules=["bls",...Object.keys(entries).filter(id=>/^bls-html-\d{4}-\d{1,2}$|^bea-\d{4}$/.test(id))];for(const key of schedules){const bls=get(key);if(Array.isArray(bls))for(const e of bls){if(typeof e?.id!=="string")continue;const p=events.get(e.id);if(!p)events.set(e.id,e);else if(p.scheduledAt===e.scheduledAt)events.set(e.id,{...p,scheduleCheckedAt:e.scheduleCheckedAt});else if(!p.releases?.length)events.set(e.id,{...e,previous:p.previous,forecasts:[]});}}
 if(fedDecision&&+now-Date.parse(fedDecision.scheduledAt)<=14*86400000){
  const existing=[...events.values()].find(e=>fedDecisionEvent(e)&&Date.parse(e.scheduledAt)===Date.parse(fedDecision.scheduledAt)&&e.unit==="percent");
  if(existing)events.set(existing.id,{...existing,policyDecision:fedDecision});
  else{
   const id="fed-policy-"+fedDecision.announcementDate,period=new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(fedDecision.announcementDate+"T00:00:00Z"));
   events.set(id,{id,title:"FOMC rate decision (target upper bound)",period,region:"US",importance:"HIGH",unit:"percent",scheduledAt:fedDecision.scheduledAt,scheduleCheckedAt:fedDecision.observedAt,scheduleUrl:fedDecision.statementUrl,forecasts:[],releases:[],policyDecision:fedDecision});
  }
 }
 const records=new Map<string,any>();for(const r of Array.isArray(i.records)?i.records:[]){if(typeof r?.id==="string")records.set(r.id,r);}
 for(const s of ["TSLA","NVDA","MSFT"]){const v=get("sec-"+s);if(Array.isArray(v))for(const r of v)if(typeof r?.id==="string"&&!records.has(r.id))records.set(r.id,r);}
 const rawCot=get("cftc");let positioning:any[]=[];if(Array.isArray(rawCot)){try{positioning=cotSummary(parseCot(rawCot.map(r=>({cftc_contract_market_code:r.code,report_date_as_yyyy_mm_dd:r.date,noncomm_positions_long_all:r.long,noncomm_positions_short_all:r.short,open_interest_all:r.openInterest})),now));}catch{}}
 const changes=Object.entries(entries).flatMap(([id,x])=>{const e=obj(x);return typeof e.changedAt==="string"&&typeof e.checkedAt==="string"?[{id,changedAt:e.changedAt,checkedAt:e.checkedAt}]:[];});
 return {fedDecision,fundamentals:{version:1,companies},macro:{...m,nominal,fedDecision,cpiReleases,observations:[...(Array.isArray(m.observations)?m.observations:[]),...observations].slice(-10000)},calendar:{version:1,events:dedupeCalendar([...events.values()],now)},intelligence:{version:1,records:[...records.values()].slice(-500)},positioning,changes,receipt:obj(c.receipt)};
}
