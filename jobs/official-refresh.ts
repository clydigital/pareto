import {compactOfficialObservations,packObservationEntry,unpackObservationValue} from "../collectors/official-observation-packing.ts";
import {recoveryJobs,fetchRecovery,recoveryHealth} from "../collectors/public-source-recovery.ts";
import {ERP_URL,parseEquityPremium} from "../core/capital-cost.ts";
import {fetchTwseRevenue} from "../collectors/twse-revenue.ts";
import {SEC_FACT_ISSUERS,fetchSecCompanyFacts} from "../collectors/sec-companyfacts.ts";
import {fetchCpiArchive,nextCpiRelease} from "../collectors/cpi-archive.ts";
import {fedDecisionCandidates,fetchFedDecision,readFedDecision} from "../collectors/fed-policy-decision.ts";
import {BLS_DIRECT,fetchBlsDirect} from "../collectors/bls-direct.ts";
import {fetchEiaWeeklySummary} from "../collectors/eia-stocks-api.ts";
import {fetchWeeklyPetroleum} from "../collectors/eia-weekly.ts";
import {fetchMyCycle} from "../collectors/malaysia-cycle.ts";
import {fetchMalaysiaMacro} from "../collectors/malaysia-macro.ts";
import {vintageJobs} from "../web/calendar-values.js";
import {mergeCalendarBootstrap} from "../web/calendar-bootstrap.js";
import {fetchCalendarVintage} from "../collectors/calendar-vintages.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {fetchJapanCpi} from "../collectors/japan-cpi.ts";
import {fetchTreasuryReal,parseJgb,JGB_URL,fetchInternational} from "../collectors/international-macro.ts";
import {join} from "node:path";
import {open,writeFile,rename,unlink} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {vaultPath} from "../research/private-vault.ts";
import {loadObject} from "./unified-refresh.ts";
import {FRED_SERIES,PUBLIC_RATE_SERIES,fetchFred,fetchFredRateCsv,fetchTreasury,parseBlsCalendar,parseBlsScheduleHtml,parseBeaScheduleHtml,calendarMonths,BLS_URL,SEC_ISSUERS,parseSecFilings,CFTC_URL,parseCot,boundedText,officialFailure,cacheEntry,type CacheEntry} from "../collectors/official-sources.ts";
export function fitsOfficialCache(old:Record<string,unknown>,entries:Record<string,CacheEntry>,id:string,candidate:CacheEntry){
 const current=Buffer.byteLength(JSON.stringify({...old,entries})),next=Buffer.byteLength(JSON.stringify({...old,entries:{...entries,[id]:candidate}}));
 return next<=7000000||next<=current;
}
// The release clock is only a retry trigger, not evidence of a published value.
// Bound the early pass to six sources, most recent releases first; a failed attempt
// is persisted separately and is never mistaken for a new observation.
export function releasePriorityPlan(events:readonly any[],now:Date,entries:Record<string,CacheEntry>,retry:Record<string,string>){
 const targets=new Map<string,number>();
 for(const e of events){
  const at=Date.parse(e?.scheduledAt??"");
  if(e?.region!=="US"||!Number.isFinite(at)||at>+now||+now-at>72*3600000)continue;
  const t=String(e.title??"").toLowerCase();
  const ids=/fomc.*(?:rate decision|policy decision)/.test(t)?["DFEDTARU"]:/consumer price index|\bcpi\b/.test(t)?["bls-direct-CUSR0000SA0","bls-direct-CUSR0000SA0L1E","CPIAUCSL_MOM","CPILFESL_MOM","CPIAUCSL","CPILFESL"]:/employment situation|nonfarm payroll/.test(t)?["bls-direct-CES0000000001","bls-direct-LNS14000000","PAYEMS","UNRATE"]:/personal income and outlays|\bpce\b/.test(t)?["PCEPI_MOM","PCEPILFE_MOM","PCEPI","PCEPILFE"]:/job openings|jolts/.test(t)?["JTSJOL","JTSHIL","JTSTSL"]:/producer price index|\bppi\b/.test(t)?["bls-direct-WPSFD4"]:[];
  for(const id of ids)targets.set(id,Math.max(targets.get(id)??-Infinity,at));
 }
 return [...targets].filter(([id,at])=>Math.max(Date.parse(entries[id]?.checkedAt??"")||0,Date.parse(retry[id]??"")||0)<at).sort((a,b)=>Number(b[0]==="DFEDTARU")-Number(a[0]==="DFEDTARU")||b[1]-a[1]).slice(0,6).map(([id])=>id);
}
export async function officialRefresh(dir:string,env:NodeJS.ProcessEnv,transport:typeof fetch,clock=()=>new Date(),deadline=Infinity,focus:boolean|"fundamentals"|"releases"=false,skipFundamentals=false,fundamentalsLimit=3){
 const lock=join(dir,".official-lock"),handle=await open(lock,"wx",0o600),tmp=join(dir,".official-"+randomUUID());
 try{
 const old=compactOfficialObservations(await loadObject(dir,"official-cache.json",7_000_000)).payload,entries=(old.version===1&&old.entries&&typeof old.entries==="object"&&!Array.isArray(old.entries)?old.entries:{}) as Record<string,CacheEntry>,results: {id:string;status:string;reason?:string}[]=[];
 const retryIds=new Set([...PUBLIC_RATE_SERIES,'us-equity-risk-premium','treasury','treasury-real','jp-cpi','my-cycle-mei','my-cycle-ipi','INDPRO','TCU','RRSFS','NEWORDER','M2SL','BUSLOANS','HOUST','NOCDFSA066MSFRBPHI','NOFDFSA066MSFRBPHI','TSSOSREVSAMFRBDAL','TSSOSFREVSAMFRBDAL','my-fx','my-cpi','my-labour','eia-weekly','eia-stocks-api','de2y','twse-revenue-2330',...Object.keys(BLS_DIRECT).map(s=>'bls-direct-'+s),...recoveryJobs,"fed-policy-decision","bls-cpi-archive","DFEDTARU","CPIAUCSL","CPILFESL","CPIAUCSL_MOM","CPILFESL_MOM","PAYEMS","UNRATE","PCEPI","PCEPILFE","PCEPI_MOM","PCEPILFE_MOM","JTSJOL","JTSHIL","JTSTSL"]),retryKey='official-source-attempts',rawRetry=entries[retryKey]?.value;
 const retry:Record<string,string>=rawRetry&&typeof rawRetry==='object'&&!Array.isArray(rawRetry)?Object.fromEntries(Object.entries(rawRetry).filter(([id,v])=>retryIds.has(id)&&typeof v==='string'&&Number.isFinite(Date.parse(v)))) as Record<string,string>:{};
 const releaseOverrides=new Set<string>();
 const run=async(id:string,ttl:number,fn:()=>Promise<unknown>,upgrade=false)=>{
 const now=clock(),prior=entries[id],age=+now-Date.parse(prior?.checkedAt??"");
 if(prior&&!upgrade&&age>=0&&age<ttl*3600000){results.push({id,status:"CACHED"});return;}
 if(+now>=deadline){results.push({id,status:"DEFERRED_TIME_BUDGET",reason:"RESERVE_PUBLICATION_TIME"});return;}
 if(retryIds.has(id)){const elapsed=+now-Date.parse(retry[id]??"");if(elapsed>=0&&elapsed<ttl*3600000&&!(upgrade&&releaseOverrides.has(id))){results.push({id,status:prior?"RETAINED_UNAVAILABLE":"UNAVAILABLE",reason:"RETRY_COOLDOWN"});return;}retry[id]=now.toISOString();}
 try{
 let value=await fn();if(Array.isArray(value)&&!value.length)throw Error("No observations");
 if(id==="treasury"&&prior){const p=prior.value as any,v=value as any;if(Array.isArray(p?.payload)&&Array.isArray(v?.payload)){const oldLast=p.payload.at(-1)?.date,newLast=v.payload.at(-1)?.date;if(oldLast&&newLast&&newLast<oldLast){results.push({id,status:"RETAINED_UNAVAILABLE",reason:"OLDER_REFERENCE_PERIOD"});return;}const byDate=new Map<string,any>(p.payload.map((r:any)=>[r.date,r]));for(const r of v.payload)byDate.set(r.date,{...byDate.get(r.date),...r});value={...v,payload:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-1000)};}}
 if((PUBLIC_RATE_SERIES.has(id)||id==="treasury-real"||["WALCL","WTREGEN","RRPONTSYD","WRESBAL"].includes(id))&&prior&&Array.isArray(value)){const previous=unpackObservationValue(prior.value);if(Array.isArray(previous)){const fresh=value as any[],oldRows=previous as any[],latest=(a:any[],k:string)=>a.filter(r=>r.id===k).map(r=>r.date).sort().at(-1)??"";if((PUBLIC_RATE_SERIES.has(id)||["WALCL","WTREGEN","RRPONTSYD","WRESBAL"].includes(id))&&oldRows.some(r=>latest(oldRows,r.id)>latest(fresh,r.id))){results.push({id,status:"RETAINED_UNAVAILABLE",reason:"OLDER_REFERENCE_PERIOD"});return;}if(id==="treasury-real"){const ids=[...new Set([...oldRows,...fresh].map(r=>r.id))];value=ids.flatMap(k=>{const map=new Map(oldRows.filter(r=>r.id===k).map(r=>[r.date,r]));for(const r of fresh.filter(r=>r.id===k))map.set(r.date,r);return [...map.values()].sort((a,b)=>a.date.localeCompare(b.date)).slice(-40);});}}}
 // Preserve newer reference periods when a release API or mirror returns a stale vintage.
 if(prior&&Array.isArray(value)&&(id.startsWith("bls-direct-")||FRED_SERIES.some(s=>s[0]===id))){
  const previous=unpackObservationValue(prior.value);
  if(Array.isArray(previous)){
   const dates=(rows:any[])=>{const latest=new Map<string,string>();for(const r of rows)if(typeof r?.id==="string"&&typeof r.date==="string"&&r.date>(latest.get(r.id)??""))latest.set(r.id,r.date);return latest;};
   const nextDates=dates(value);
   if([...dates(previous)].some(([metric,date])=>(nextDates.get(metric)??"")<date)){results.push({id,status:"RETAINED_UNAVAILABLE",reason:"OLDER_REFERENCE_PERIOD"});return;}
  }
 }
 // A stale mirror of the rolling national release must not erase a newer CPI month.
 if(id==="jp-cpi"&&prior){const previous=unpackObservationValue(prior.value);
 if(Array.isArray(previous)&&Array.isArray(value)&&previous.some((x:any)=>x.id==="JP_CPI_YOY"&&typeof x.date==="string"&&value.every((v:any)=>v.date<x.date))){results.push({id,status:"RETAINED_UNAVAILABLE",reason:"OLDER_REFERENCE_PERIOD"});return;}}
 const candidate=packObservationEntry(cacheEntry(value,clock(),prior));
 // Reserve space for receipts and subsequent preparation. Keep an existing
 // observation if replacement cannot fit, rather than abort the whole refresh.
 if(!fitsOfficialCache(old,entries,id,candidate)){results.push({id,status:prior?"RETAINED_UNAVAILABLE":"CACHE_BUDGET_DEFERRED",reason:"CACHE_CAPACITY"});return;}
 entries[id]=candidate;results.push({id,status:candidate.hash===prior?.hash?"UNCHANGED":"UPDATED"});
 }catch(e){results.push({id,status:prior?"RETAINED_UNAVAILABLE":"UNAVAILABLE",reason:officialFailure(e)});}
 };
 // Fundamentals previously ran at the end of the budget. Collect the same bounded rotating batch first, except on macro-only seeds.
 if((focus===false||focus==="fundamentals")&&!skipFundamentals){
 const factKeys=Object.keys(SEC_FACT_ISSUERS) as (keyof typeof SEC_FACT_ISSUERS)[];
 if(env.SEC_USER_AGENT&&/@/.test(env.SEC_USER_AGENT)&&env.SEC_USER_AGENT.length<200){
  const key="sec-facts-attempts",raw=entries[key]?.value;
  const tried:Record<string,string>=raw&&typeof raw==="object"&&!Array.isArray(raw)?Object.fromEntries(Object.entries(raw).filter(([k,v])=>factKeys.includes(k as any)&&typeof v==="string"&&Number.isFinite(Date.parse(v)))) as Record<string,string>:{};
  const due=factKeys.filter(s=>(!entries["sec-facts-"+s]||+clock()-Date.parse(entries["sec-facts-"+s].checkedAt)>=24*3600000)&&(!tried[s]||+clock()-Date.parse(tried[s])>=12*3600000)).sort((a,b)=>Number(!!entries["sec-facts-"+a])-Number(!!entries["sec-facts-"+b])||Date.parse(tried[a]??"1970-01-01")-Date.parse(tried[b]??"1970-01-01")).slice(0,focus==="fundamentals"?Math.max(3,Math.min(12,Number.isInteger(fundamentalsLimit)?fundamentalsLimit:3)):3);
  for(const s of due){if(+clock()+12000>=deadline){results.push({id:"sec-facts-"+s,status:"DEFERRED_TIME_BUDGET"});continue;}tried[s]=clock().toISOString();await run("sec-facts-"+s,24,()=>fetchSecCompanyFacts(s,env.SEC_USER_AGENT!,transport,clock()));const result=results.at(-1);if(result?.reason==="HTTP_429"||result?.reason==="HTTP_403"){results.push({id:"sec-companyfacts",status:"DEFERRED_TIME_BUDGET",reason:"SOURCE_THROTTLE_OR_DENIAL"});break;}}
  if(due.length)entries[key]=cacheEntry(tried,clock(),entries[key]);else results.push({id:"sec-companyfacts",status:"NOT_DUE"});
 }else results.push({id:"sec-companyfacts",status:"CONTACT_REQUIRED"});

 }
 if((focus===false||focus==="fundamentals")&&!skipFundamentals)await run("us-equity-risk-premium",168,async()=>{const value=parseEquityPremium(await boundedText(new URL(ERP_URL),transport,{accept:"text/html"},1500000,undefined,10000),clock());const prior=entries["us-equity-risk-premium"]?.value as any;if(prior?.date&&value.date<prior.date)throw Error("Older ERP reference period");return value;});
 const secResults=results.filter(r=>r.id==="sec-companyfacts"||r.id.startsWith("sec-facts-"));
 const fundamentalsReceipt=secResults.length?{asOf:clock().toISOString(),results:secResults}:old.fundamentalsReceipt;
 if(focus==="fundamentals"){
 const record={...old,version:1,entries,fundamentalsReceipt};
 const body=JSON.stringify(record);if(Buffer.byteLength(body)>7000000)throw Error("Official cache exceeds bound");await writeFile(tmp,body,{mode:0o600,flag:"wx"});await rename(tmp,join(dir,"official-cache.json"));return {asOf:clock().toISOString(),results};
 }
 // Release-sensitive sources are protected from optional enrichment and long history calls.
 // A known elapsed release may break a pre-release cooldown once; an actual post-release
 // attempt (including a failure) reinstates cooldown. Never infer an actual from a schedule.
 const releaseCalendar=mergeCalendarBootstrap(mergeOfficial({},{},{},{version:1,entries},clock()).calendar,+clock());
 // Validate one latest elapsed policy decision under the existing official lease.
 // A statement and directive consume two of the six early-source slots.
 const fedCandidate=fedDecisionCandidates(releaseCalendar.events,old,clock())[0];
 const priorFed=readFedDecision(entries["fed-policy-decision"]?.value,clock());
 let policyCalls=0;
 if(fedCandidate&&(!priorFed||Date.parse(fedCandidate.scheduledAt)>Date.parse(priorFed.scheduledAt))){
  const last=Date.parse(retry["fed-policy-decision"]??"");
  if(+clock()+12000>=deadline)results.push({id:"fed-policy-decision",status:"DEFERRED_TIME_BUDGET"});
  else if(Number.isFinite(last)&&+clock()-last<12*3600000&&last>=Date.parse(fedCandidate.scheduledAt))results.push({id:"fed-policy-decision",status:"RETAINED_UNAVAILABLE",reason:"RETRY_COOLDOWN"});
  else{
   releaseOverrides.add("fed-policy-decision");policyCalls=2;
   await run("fed-policy-decision",12,()=>fetchFedDecision(fedCandidate,transport,clock),true);
  }
 }
 // One dated CPI archive request substitutes for one existing early slot.
 const cpiCandidate=nextCpiRelease(releaseCalendar.events,entries["bls-cpi-archive"]?.value,clock());
 let cpiCalls=0;
 if(cpiCandidate){
  const last=Date.parse(retry["bls-cpi-archive"]??"");
  if(+clock()+12000>=deadline)results.push({id:"bls-cpi-archive",status:"DEFERRED_TIME_BUDGET"});
  else if(Number.isFinite(last)&&+clock()-last<24*3600000&&last>=Date.parse(cpiCandidate.scheduledAt))results.push({id:"bls-cpi-archive",status:entries["bls-cpi-archive"]?"RETAINED_UNAVAILABLE":"UNAVAILABLE",reason:"RETRY_COOLDOWN"});
  else{
   releaseOverrides.add("bls-cpi-archive");cpiCalls=1;
   await run("bls-cpi-archive",24,()=>fetchCpiArchive(cpiCandidate,entries["bls-cpi-archive"]?.value,transport,clock),true);
  }
 }
 const urgent=releasePriorityPlan(releaseCalendar.events,clock(),entries,retry).slice(0,6-policyCalls-cpiCalls);
 for(const id of urgent)releaseOverrides.add(id);
 const specsByKey=new Map(FRED_SERIES.map(s=>[s[0],s] as const));
 const runFred=async(s:typeof FRED_SERIES[number],upgrade=false)=>{
  const publicRate=PUBLIC_RATE_SERIES.has(s[0]);
  if(!env.FRED_API_KEY?.trim()&&!publicRate){results.push({id:s[0],status:"NO_CREDENTIAL"});return;}
  if(s[0].startsWith("BAML")&&env.PARETO_ICE_DATA_APPROVED!=="yes"){results.push({id:s[0],status:"RIGHTS_UNCONFIRMED"});return;}
  await run(s[0],s[5],async()=>{if(env.FRED_API_KEY?.trim()){try{return await fetchFred(s,env.FRED_API_KEY,transport,clock());}catch(e){if(!publicRate)throw e;}}return fetchFredRateCsv(s,transport,clock());},upgrade);
 };
 const priorityIds=new Set<string>();
 for(const id of urgent){
  if(+clock()+12000>=deadline){results.push({id,status:"DEFERRED_TIME_BUDGET",reason:"RESERVE_PUBLICATION_TIME"});continue;}
  const series=id.startsWith("bls-direct-")?id.slice("bls-direct-".length) as keyof typeof BLS_DIRECT:null;
  if(series&&Object.hasOwn(BLS_DIRECT,series))await run(id,24,()=>fetchBlsDirect(series,transport,clock(),env.BLS_API_KEY),true);
  else {const spec=specsByKey.get(id as typeof FRED_SERIES[number][0]);if(spec)await runFred(spec,true);}
  priorityIds.add(id);
 }
 if(focus==="releases"){
  entries[retryKey]=cacheEntry(retry,clock(),entries[retryKey]);
  const record={...old,version:1,entries,receipt:{asOf:clock().toISOString(),results}};
  const body=JSON.stringify(record);if(Buffer.byteLength(body)>7000000)throw Error("Official cache exceeds bound");
  await writeFile(tmp,body,{mode:0o600,flag:"wx"});await rename(tmp,join(dir,"official-cache.json"));return record.receipt;
 }
 // Rates first on both full and focused runs: direct official source before fallbacks.
 const nominalCache=entries["treasury"]?.value as any,realCache=unpackObservationValue(entries["treasury-real"]?.value);
 const nominalUpgrade=Array.isArray(nominalCache?.payload)&&!nominalCache.payload.some((r:any)=>Number.isFinite(r.year5));
 const realUpgrade=Array.isArray(realCache)&&["US05Y_REAL","US07Y_REAL","US10Y_REAL","US20Y_REAL","US30Y_REAL"].some(id=>!realCache.some((r:any)=>r.id===id));
 await run("treasury",6,()=>fetchTreasury(transport,clock()),nominalUpgrade);
 await run("treasury-real",6,()=>fetchTreasuryReal(transport,clock()),realUpgrade);
 if(focus){
  await run("jgb2y",6,async()=>parseJgb(await boundedText(new URL(JGB_URL),transport),clock()));
  await run("de2y",6,()=>fetchInternational("DE",transport,clock()));
  await run("boj-policy",12,()=>fetchInternational("JP",transport,clock()));
 }
 // Preserve the release-priority lane and direct Treasury precedence. Within
 // the existing refresh budget, attempt core economic evidence before optional
 // series so repeated deadline exhaustion cannot systematically starve JOLTS/PCE.
 const coreFredOrder=["DFII10","T10YIE","BAMLH0A0HYM2","BAMLH0A3HYC","DFEDTARU","WALCL","WTREGEN","WRESBAL","RRPONTSYD","CPIAUCSL_MOM","CPILFESL_MOM","PCEPI_MOM","PCEPILFE_MOM","PAYEMS","UNRATE","JTSJOL","JTSHIL","JTSTSL","CPIAUCSL","CPILFESL","PCEPI","PCEPILFE"];
 const rank=(key:string)=>{const n=coreFredOrder.indexOf(key);return n<0?coreFredOrder.length:n;};
 for(const s of [...FRED_SERIES].sort((a,b)=>rank(a[0])-rank(b[0]))){
  if(priorityIds.has(s[0]))continue;
  if(focus&&!PUBLIC_RATE_SERIES.has(s[0])&&!/^(DFII10|T10YIE|BAMLH0A0HYM2|BAMLH0A3HYC|DFEDTARU|ECBDFR|CPIAUCSL|CPILFESL|PCEPI|PCEPILFE|PAYEMS|UNRATE|JTSJOL|JTSHIL|JTSTSL|WALCL|WTREGEN|WRESBAL|RRPONTSYD)(?:_MOM)?$/.test(s[0]))continue;
 const publicRate=PUBLIC_RATE_SERIES.has(s[0]);
 // Avoid duplicate FRED real-curve calls when the direct Treasury observation is current.
 if(/^DFII(?:5|7|20|30)$/.test(s[0])){const direct=unpackObservationValue(entries["treasury-real"]?.value);const nominal=entries["treasury"]?.value as any;const latest=Array.isArray(nominal?.payload)?nominal.payload.at(-1)?.date:null;if(latest&&Array.isArray(direct)&&direct.some((r:any)=>r.id===s[1]&&r.date===latest)&&+clock()-Date.parse(latest)<4*86400000){results.push({id:s[0],status:"COVERED_BY_TREASURY"});continue;}}
 if(!env.FRED_API_KEY?.trim()&&!publicRate){results.push({id:s[0],status:"NO_CREDENTIAL"});continue;}
 if(s[0].startsWith("BAML")&&env.PARETO_ICE_DATA_APPROVED!=="yes"){results.push({id:s[0],status:"RIGHTS_UNCONFIRMED"});continue;}
 await run(s[0],s[5],async()=>{if(env.FRED_API_KEY?.trim()){try{return await fetchFred(s,env.FRED_API_KEY,transport,clock());}catch(e){if(!publicRate)throw e;}}return fetchFredRateCsv(s,transport,clock());});
 }
 if(focus){
  for(const s of Object.keys(BLS_DIRECT) as (keyof typeof BLS_DIRECT)[])if(!priorityIds.has("bls-direct-"+s))await run("bls-direct-"+s,24,()=>fetchBlsDirect(s,transport,clock(),env.BLS_API_KEY));
  entries[retryKey]=cacheEntry(retry,clock(),entries[retryKey]);
  const record={...old,version:1,entries,receipt:{asOf:clock().toISOString(),results}};
  const body=JSON.stringify(record);if(Buffer.byteLength(body)>7000000)throw Error("Official cache exceeds bound");
  await writeFile(tmp,body,{mode:0o600,flag:"wx"});await rename(tmp,join(dir,"official-cache.json"));return record.receipt;
 }
 for(const s of Object.keys(BLS_DIRECT) as (keyof typeof BLS_DIRECT)[])if(!priorityIds.has("bls-direct-"+s))await run("bls-direct-"+s,24,()=>fetchBlsDirect(s,transport,clock(),env.BLS_API_KEY));
 await run("twse-revenue-2330",24,()=>fetchTwseRevenue(transport,clock()));
 await run("my-fx",12,()=>fetchMalaysiaMacro("fx",transport,clock()));
 await run("my-cpi",24,()=>fetchMalaysiaMacro("cpi",transport,clock()));
 await run("my-labour",24,()=>fetchMalaysiaMacro("labour",transport,clock()));
 // Monthly data; one attempt per source per week, within existing time/cache budget.
 for(const kind of ["mei","ipi"] as const)await run("my-cycle-"+kind,168,()=>fetchMyCycle(kind,transport,clock()));
 // Once per day, never poll around the release. EIA reserves the right to block anonymous automated clients.
 await run("eia-weekly",24,()=>fetchWeeklyPetroleum(transport,clock(),env.EIA_USER_AGENT??env.SEC_USER_AGENT));
 const weekly=unpackObservationValue(entries["eia-weekly"]?.value),latestStock=Array.isArray(weekly)?weekly.filter((r:any)=>r.id==="EIA_CRUDE_STOCKS").map((r:any)=>r.date).sort().at(-1):null;
 const weeklyReceipt=results.find(r=>r.id==="eia-weekly");
 // Single existing fallback call for stocks and verified weekly flows; never replace the primary balance sheet.
 if(!latestStock||+clock()-Date.parse(latestStock)>10*86400000||["UNAVAILABLE","RETAINED_UNAVAILABLE"].includes(weeklyReceipt?.status??"")){
  if(env.EIA_API_KEY?.trim())await run("eia-stocks-api",24,()=>fetchEiaWeeklySummary(transport,clock(),env.EIA_API_KEY!));
  else results.push({id:"eia-stocks-api",status:"NO_CREDENTIAL"});
 }
 await run("jgb2y",6,async()=>parseJgb(await boundedText(new URL(JGB_URL),transport),clock()));
 await run("de2y",6,()=>fetchInternational("DE",transport,clock()));
 await run("boj-policy",12,()=>fetchInternational("JP",transport,clock()));
 await run("jp-cpi",24,()=>fetchJapanCpi(transport,clock()));
 await run("bls",12,async()=>parseBlsCalendar(await boundedText(new URL(BLS_URL),transport,{accept:"text/calendar"}),clock()));
 // Independent HTML schedules avoid making the iCalendar endpoint a single point of failure.
 const months=calendarMonths(clock());
 for(const {year,month} of months){
  const path="/schedule/"+year+"/"+String(month).padStart(2,"0")+"_sched_list.htm",url="https://www.bls.gov"+path;
  await run("bls-html-"+year+"-"+month,24,async()=>{
   try{return parseBlsScheduleHtml(await boundedText(new URL(url),transport,{accept:"text/html"}),year,month,url,clock());}
   catch{return parseBlsScheduleHtml(await boundedText(new URL("https://blsmon1.bls.gov"+path),transport,{accept:"text/html"}),year,month,"https://blsmon1.bls.gov"+path,clock());}
  });
 }
 for(const year of [...new Set(months.map(m=>m.year))]){
  const current=clock().getUTCFullYear();if(year!==current&&year!==current+1)continue;
  const url="https://www.bea.gov/news/schedule"+(year===current?"":"/next-year");
  await run("bea-"+year,24,async()=>parseBeaScheduleHtml(await boundedText(new URL(url),transport,{accept:"text/html"}),year,url,clock()));
 }
 // Expire only derived schedules outside the rolling view; source releases are untouched.
 for(const id of Object.keys(entries))if(/^bls-html-\d{4}-\d{1,2}$/.test(id)&&!months.some(m=>id==="bls-html-"+m.year+"-"+m.month)||/^bea-\d{4}$/.test(id)&&!months.some(m=>id==="bea-"+m.year))delete entries[id];
 // Fetch only exact calendar-linked, bounded date vintages using the existing free FRED credential.
 const calendarNow=clock(),calendar=mergeCalendarBootstrap(mergeOfficial({},{},{},{version:1,entries},calendarNow).calendar,+calendarNow);
 const vintagePlan=vintageJobs(calendar.events,+calendarNow);
 const allowed=new Set(vintagePlan.map(j=>j.key));
 for(const id of Object.keys(entries))if(id.startsWith("calendar-vintage-")&&id!=="calendar-vintage-attempts"&&!allowed.has(id))delete entries[id];
 // Keep attempt receipts separate from successful observations; repeated provider failure
 // must not starve other metrics. This is a bounded derived cache, not a historical source archive.
 const attemptKey="calendar-vintage-attempts",rawAttempts=entries[attemptKey]?.value;
 const attempts:Record<string,string>=rawAttempts&&typeof rawAttempts==="object"&&!Array.isArray(rawAttempts)?Object.fromEntries(Object.entries(rawAttempts).filter(([k,v])=>allowed.has(k)&&typeof v==="string"&&Number.isFinite(Date.parse(v)))) as Record<string,string>:{};
 if(env.FRED_API_KEY?.trim()){
  const due=vintagePlan.filter(j=>(!entries[j.key]||+calendarNow-Date.parse(entries[j.key].checkedAt)>=168*3600000)&&(!attempts[j.key]||+calendarNow-Date.parse(attempts[j.key])>=12*3600000))
   .sort((a,b)=>(Date.parse(attempts[a.key]??"1970-01-01")-Date.parse(attempts[b.key]??"1970-01-01"))).slice(0,8);
  for(const job of due){attempts[job.key]=clock().toISOString();await run(job.key,168,()=>fetchCalendarVintage(job,env.FRED_API_KEY!,transport,clock()));}
 }else if(vintagePlan.length)results.push({id:"calendar-vintages",status:"NO_CREDENTIAL"});
 if(vintagePlan.length)entries[attemptKey]=cacheEntry(attempts,clock(),entries[attemptKey]);
 await run("cftc",24,async()=>{const u=new URL(CFTC_URL);u.searchParams.set("$where","cftc_contract_market_code in ('088691','067651')");u.searchParams.set("$order","report_date_as_yyyy_mm_dd DESC");u.searchParams.set("$limit","120");return parseCot(JSON.parse(await boundedText(u,transport,{accept:"application/json"})),clock());});
 if(env.SEC_USER_AGENT&&/@/.test(env.SEC_USER_AGENT)&&env.SEC_USER_AGENT.length<200){for(const s of Object.keys(SEC_ISSUERS) as (keyof typeof SEC_ISSUERS)[])await run("sec-"+s,6,async()=>parseSecFilings(s,JSON.parse(await boundedText(new URL("https://data.sec.gov/submissions/CIK"+SEC_ISSUERS[s]+".json"),transport,{"User-Agent":env.SEC_USER_AGENT!,accept:"application/json"})),clock()));}
 else results.push({id:"sec",status:"CONTACT_REQUIRED"});
 // Compact admitted issuer facts only; never store full companyfacts payloads.
 // Bounded additional public-data research, after existing collectors.
 // Keep space for the market lane and avoid discarding a good primary cache.
 for(const id of recoveryJobs){
  // Candidate admission uses the actual bounded cache, including existing data.
  // Do not starve small funding/liquidity records because unrelated entries exceed an obsolete 2.4 MB threshold.
  await run(id,id.startsWith("cftc")?24:12,async()=>fetchRecovery(id,transport,clock()));
 }
 const recoveryReceipt=recoveryJobs.map(id=>({id,attempt:results.find(r=>r.id===id)?.status??"NOT_RUN",...recoveryHealth(entries[id]?.value,id,clock())}));
 entries["public-recovery-health"]=cacheEntry(recoveryReceipt,clock(),entries["public-recovery-health"]);
 entries[retryKey]=cacheEntry(retry,clock(),entries[retryKey]);
 const record={...old,version:1,entries,fundamentalsReceipt,receipt:{asOf:clock().toISOString(),results}};
 const body=JSON.stringify(record);if(Buffer.byteLength(body)>7000000)throw Error("Official cache exceeds bound");await writeFile(tmp,body,{mode:0o600,flag:"wx"});await rename(tmp,join(dir,"official-cache.json"));return record.receipt;
 }finally{await unlink(tmp).catch(()=>{});await handle.close();await unlink(lock);}
}
if(process.argv[1]?.replaceAll("\\","/").endsWith("/jobs/official-refresh.ts")||process.argv[1]==="jobs/official-refresh.ts"){
 if(process.env.PARETO_OFFICIAL_MODE!=="collect")console.log(JSON.stringify({mode:"plan",network:false,sources:["FRED","Treasury","BLS","CFTC","SEC"]}));
 else{if(process.env.PARETO_OFFICIAL_APPROVED!=="yes")throw Error("Confirm source terms and private retention");console.log(JSON.stringify(await officialRefresh(await vaultPath(process.env.PARETO_MARKET_VAULT??""),process.env,fetch)));}
}
