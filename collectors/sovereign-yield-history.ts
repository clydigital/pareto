import {boundedText,officialFailure,parseTreasury} from "./official-sources.ts";
import {parseNominal} from "../core/macro-conditions.ts";
import {buildYieldDifferentials,type YieldPoint,type YieldSeries} from "../core/yield-differentials.ts";
const DAY=86400000,MAX_ROWS=1800,MAX_CACHE=6900000;
const JP_CURRENT="https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/jgbcme.csv";
const JP_ARCHIVE="https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/historical/jgbcme_all.csv";
const US_URL="https://home.treasury.gov/treasury-daily-interest-rate-xml-feed";
const DE_URL="https://www.bundesbank.de/en/statistics/money-and-capital-markets/interest-rates-and-yields/daily-yields-of-current-federal-securities-772220";
const DE_KEYS={DE02Y:"D.REN.EUR.A610.000000WT0202.A",DE10Y:"D.REN.EUR.A630.000000WT1010.A"} as const;
const SPEC={US02Y:["US Treasury",US_URL],US10Y:["US Treasury",US_URL],JP02Y:["Japan Ministry of Finance",JP_CURRENT],JP10Y:["Japan Ministry of Finance",JP_CURRENT],DE02Y:["Deutsche Bundesbank",DE_URL],DE10Y:["Deutsche Bundesbank",DE_URL]} as const;
type Id=keyof typeof SPEC;
type State={version:1;rows:Partial<Record<Id,YieldPoint[]>>;attempts:Record<string,string>;successful:Record<string,string>};
const date=(d:string)=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
const obj=(v:unknown):Record<string,any>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,any>:{};
const good=(r:YieldPoint,now:Date)=>date(r.date)&&Date.parse(r.date)<=+now&&Number.isFinite(r.value)&&r.value>=-5&&r.value<=30;
const start=(now:Date)=>new Date(Date.UTC(now.getUTCFullYear()-6,now.getUTCMonth(),1)).toISOString().slice(0,10);
function merge(a:YieldPoint[],b:YieldPoint[],now:Date){
 const m=new Map<string,YieldPoint>();for(const r of [...a,...b])if(good(r,now)&&r.date>=start(now))m.set(r.date,r);
 return [...m.values()].sort((x,y)=>x.date.localeCompare(y.date)).slice(-MAX_ROWS);
}
function amount(v:string){if(!/^[-+]?\d+(?:\.\d+)?$/.test(v))throw Error("Invalid yield value");return Number(v);}
export function parseJgbYieldPair(csv:string,now:Date){
 const lines=csv.replace(/^\uFEFF/,"").split(/\r?\n/),h=lines.findIndex(l=>/^"?Date"?,/.test(l.trim()));
 if(h<0)throw Error("JGB header missing");
 const cell=(l:string)=>l.split(",").map(x=>x.trim().replace(/^"|"$/g,""));
 const cols=cell(lines[h]),ix=[cols.indexOf("2Y"),cols.indexOf("10Y")];if(ix.some(i=>i<1))throw Error("JGB tenor missing");
 const rows:[YieldPoint[],YieldPoint[]]=[[],[]],seen=new Set<string>();
 for(const l of lines.slice(h+1)){
  const c=cell(l),m=c[0]?.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);if(!m)continue;
  const d=m[1]+"-"+m[2].padStart(2,"0")+"-"+m[3].padStart(2,"0");
  if(!date(d)||Date.parse(d)>+now||seen.has(d))throw Error("JGB date mismatch");seen.add(d);
  if(d<start(now))continue;
  ix.forEach((idx,i)=>{const v=c[idx];if(!v||v==="-")return;const p={date:d,value:amount(v)};if(!good(p,now))throw Error("JGB value mismatch");rows[i].push(p);});
 }
 if(rows.some(a=>!a.length))throw Error("JGB tenor unavailable");
 return {JP02Y:merge([],rows[0],now),JP10Y:merge([],rows[1],now)};
}
export function parseBundesbankYieldCsv(csv:string,id:keyof typeof DE_KEYS,now:Date){
 const cells=(l:string)=>{const a=l.match(/(?:^|,)(?:"(?:[^"]|"")*"|[^,]*)/g);if(!a||a.join("")!==l)throw Error("Invalid CSV");return a.map((v,i)=>(i?v.slice(1):v).replace(/^"|"$/g,"").replace(/""/g,'"').trim());};
 const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/),header=cells(lines[0]),ix=(k:string)=>header.indexOf(k);
 const day=ix("TIME_PERIOD"),value=ix("OBS_VALUE"),flow=ix("DATAFLOW")>=0?ix("DATAFLOW"):ix("STRUCTURE_ID"),key=ix("KEY"),freq=ix("FREQ");
 if(lines.length>2500||new Set(header).size!==header.length||day<0||value<0||flow<0)throw Error("Bundesbank CSV schema");
 const rows:YieldPoint[]=[],seen=new Set<string>();
 for(const l of lines.slice(1)){
  if(!l.trim())continue;const c=cells(l);
  if(c.length!==header.length||!/(^|[:,])BBSSY(?:\(|$)/.test(c[flow])||!(key>=0?c[key]===DE_KEYS[id]:freq>=0&&c.slice(freq,freq+6).join(".")===DE_KEYS[id]))throw Error("Bundesbank identity mismatch");
  if(!c[value]||c[value]===".")continue;
  const r={date:c[day],value:amount(c[value])};if(!good(r,now)||seen.has(r.date))throw Error("Bundesbank observation mismatch");seen.add(r.date);rows.push(r);
 }if(!rows.length)throw Error("Bundesbank empty");return merge([],rows,now);
}
function readState(cache:unknown,now:Date):State{
 const raw=obj(obj(cache).sovereignYieldHistory),s:State={version:1,rows:{},attempts:{},successful:{}};
 if(raw.version!==1)return s;
 for(const id of Object.keys(SPEC) as Id[]){const a=obj(raw.rows)[id];if(Array.isArray(a)&&a.length<=MAX_ROWS&&a.every(r=>r&&good(r,now))&&new Set(a.map(r=>r.date)).size===a.length)s.rows[id]=a;}
 const allowed=(k:string)=>/^(?:us-20\d\d|jp-archive|jp-current|DE02Y|DE10Y)$/.test(k);
 for(const field of ["attempts","successful"] as const)for(const [k,v] of Object.entries(obj(raw[field])))if(allowed(k)&&typeof v==="string"&&Number.isFinite(Date.parse(v))&&Date.parse(v)<=+now)s[field][k]=v;
 return s;
}
function existingUs(cache:unknown,now:Date):Partial<Record<Id,YieldPoint[]>>{
 const nominal=parseNominal(obj(obj(obj(cache).entries).treasury).value,now);
 if(nominal?.provider!=="US Treasury")return {};
 return {US02Y:nominal.rows.map(r=>({date:r.date,value:r.year2})),US10Y:nominal.rows.map(r=>({date:r.date,value:r.year10}))};
}
// A delayed primary is still entitled to the official lane when a lease was granted.
// A standalone recovery trigger, a market-only lease or an expired time budget is not.
export function yieldHistoryDue(officialDue:boolean,recovery:boolean,latePrimary:boolean,elapsedMs:number){
 return officialDue&&(!recovery||latePrimary)&&elapsedMs<150000;
}
export function readOfficialYieldDifferentials(cache:unknown,now:Date){
 const state=readState(cache,now),us=existingUs(cache,now),series:Partial<Record<Id,YieldSeries>>={};
 for(const id of Object.keys(SPEC) as Id[]){
  const rows=merge(state.rows[id]??[],us[id]??[],now);
  if(rows.length)series[id]={id,source:SPEC[id][0],url:SPEC[id][1],rows};
 }
 return buildYieldDifferentials(series,now);
}
/** Existing official lease only; public agencies, at most two bounded calls per
 * invocation, no retry inside run, no private/licensed Canadian benchmark data. */
export async function collectOfficialYieldHistory(cache:unknown,transport:typeof fetch,now:Date){
 let state=readState(cache,now);
 const receipts:Record<string,string>={};
 const elapsed=(k:string)=>+now-(Date.parse(state.attempts[k]??"")||0);
 const years=Array.from({length:7},(_,i)=>now.getUTCFullYear()-i);
 const us=existingUs(cache,now);
 const usReady=(year:number)=>year===now.getUTCFullYear()&&(us.US02Y??[]).some(r=>r.date.startsWith(String(year)))||!!state.successful["us-"+year];
 const year=years.find(y=>!usReady(y)&&elapsed("us-"+y)>=DAY);
 const countries=["jp-current","jp-archive","DE02Y","DE10Y"].filter(k=>elapsed(k)>=(k==="jp-archive"?7*DAY:DAY));
 countries.sort((a,b)=>(Date.parse(state.attempts[a]??"")||0)-(Date.parse(state.attempts[b]??"")||0));
 // With the current US and JP legs already in cache, acquire missing German legs
 // before older US annual files or the Japanese archive. Preserve per-source cooldowns.
 const paired=usReady(now.getUTCFullYear())&&!!state.rows.JP02Y?.length&&!!state.rows.JP10Y?.length;
 const missing=paired?countries.filter(k=>(k==="DE02Y"||k==="DE10Y")&&!state.rows[k]?.length):[];
 const jobs=[...missing,...(year==null?[]:["us-"+year]),...countries.filter(k=>!missing.includes(k))].slice(0,2);
 for(const key of jobs){
  state.attempts[key]=now.toISOString();
  try{
   let next:Partial<Record<Id,YieldPoint[]>>;
   if(key.startsWith("us-")){
    const u=new URL("https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml");u.searchParams.set("data","daily_treasury_yield_curve");u.searchParams.set("field_tdr_date_value",key.slice(3));
    const p=parseTreasury(await boundedText(u,transport,{accept:"application/xml"},4000000,undefined,8000),now);
    if(p.payload.some(r=>!r.date.startsWith(key.slice(3))))throw Error("Treasury year mismatch");
    next={US02Y:p.payload.map(r=>({date:r.date,value:r.year2})),US10Y:p.payload.map(r=>({date:r.date,value:r.year10}))};
   }else if(key==="jp-current"||key==="jp-archive")next=parseJgbYieldPair(await boundedText(new URL(key==="jp-current"?JP_CURRENT:JP_ARCHIVE),transport,{},2000000,undefined,8000),now);
   else{
    const id=key as keyof typeof DE_KEYS,u=new URL("https://api.statistiken.bundesbank.de/rest/data/BBSSY/"+DE_KEYS[id]);
    u.searchParams.set("startPeriod",start(now));u.searchParams.set("endPeriod",now.toISOString().slice(0,10));u.searchParams.set("format","sdmx_csv");u.searchParams.set("lang","en");
    next={[id]:parseBundesbankYieldCsv(await boundedText(u,transport,{accept:"text/csv"},2000000,undefined,8000),id,now)};
   }
   const candidate:State={...state,rows:{...state.rows},successful:{...state.successful,[key]:now.toISOString()}};
   for(const [k,v] of Object.entries(next)){const id=k as Id;candidate.rows[id]=merge(state.rows[id]??[],v,now);}
   if(Buffer.byteLength(JSON.stringify({...obj(cache),sovereignYieldHistory:candidate}))>MAX_CACHE){receipts[key]="CACHE_CAPACITY";continue;}
   state=candidate;receipts[key]="ACQUIRED";
  }catch(e){receipts[key]=officialFailure(e);}
 }
 const candidate={...obj(cache),sovereignYieldHistory:state};
 return {cache:Buffer.byteLength(JSON.stringify(candidate))<=MAX_CACHE?candidate:cache,statuses:receipts};
}
