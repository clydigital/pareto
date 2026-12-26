import {collectOfficialYieldHistory,yieldHistoryDue} from "../collectors/sovereign-yield-history.ts";
import {collectPizzinoBtc} from "../collectors/pizzino-btc.ts";
import {collectQuantPublic} from "../collectors/quant-public.ts";
import {collectKeylessMacro} from "../collectors/keyless-macro.ts";
import {collectKeylessSocial} from "../collectors/keyless-social.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {collectIndustryRss} from "../collectors/industry-rss.ts";
import {collectStocktwitsNews} from "../collectors/stocktwits-news.ts";
import {collectOfficialExtensions} from "../collectors/official-extensions.ts";
import {collectPublicOpportunities} from "../collectors/public-opportunities.ts";
import {collectEcbReference} from "../collectors/ecb-reference-fx.ts";
import {collectIndexBreadth} from "../collectors/index-breadth.ts";
import {technicalBacklog} from "../research/technical-backlog.ts";
import {recordScheduledCollection,recordRecoveryCollection} from "../research/collection-watchdog.ts";
import {COLLECTION_SCHEDULE_MYT,COLLECTION_RECOVERY_MYT,isRecoveryCron,recoveryTargetSlot,delayedRecoveryTarget,latePrimaryRecoveryTarget,collectionRecoveryDecision} from "../web/collection-schedule.js";
import {repackPrivateMarketCache} from "./private-cache-repack.ts";
import {collectHostedX,readHostedX} from "./hosted-x-wire.ts";
import {marketActivation,bulkMarketActivation} from "../runtime/credentials.ts";
import {importMarketSeed} from "./market-seed.ts";
import {prepareHostedPacket} from "../research/hosted-packet.ts";
import {collectionHealth} from "../research/collection-health.ts";
import {collectHostedMarket,NATIVE_CORE} from "./hosted-market-pilot.ts";
import {collectBulkMarket,groupedReleaseDue} from "../collectors/massive-bulk-market.ts";
import {officialDashboard} from "../research/official-dashboard.ts";
import {readEarningsArchive} from "../core/earnings-archive.ts";
import {sharedMarket} from "../web/shared-market.js";
import {mkdtemp,writeFile,readFile,rm,appendFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {officialRefresh} from "./official-refresh.ts";
import {AUDIENCE} from "../storage/oidc-auth.ts";
const workerStarted=Date.now();
const runStart=process.env.PARETO_RUN_STARTED_AT??"";
const runAttempt=Number(process.env.GITHUB_RUN_ATTEMPT??"0");
const runId=process.env.GITHUB_RUN_ID??"";
let phase="START";
async function stage(name:string,status:string,details=""){
 phase=name;
 // Only caller-supplied bounded enum/counts, no provider bodies, URLs, tokens or account data.
 const line=name+" | "+status+(details?" | "+details:"");
 console.log("PARETO_STAGE "+line);
 if(process.env.GITHUB_STEP_SUMMARY)try{await appendFile(process.env.GITHUB_STEP_SUMMARY,"- "+line+"\n");}catch{}
}
const ENDPOINT="https://qdtlrfgxpsnxajiptrno.supabase.co/functions/v1/pareto-official-cache";
async function call(op:string,args:Record<string,unknown>={}){
 const request=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,secret=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(!request||!secret)throw Error("GitHub identity unavailable");
 const u=new URL(request);if(u.protocol!=="https:")throw Error("Invalid identity URL");u.searchParams.set("audience",AUDIENCE);
 const r=await fetch(u,{headers:{Authorization:"Bearer "+secret},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Identity unavailable");const token=(await r.json()).value;if(typeof token!=="string"||token.length>16000)throw Error("Invalid identity");
 const result=await fetch(ENDPOINT,{method:"POST",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({op,...args}),redirect:"error",signal:AbortSignal.timeout(op==="commit_dashboard"?50000:25000)});
 if(!result.ok){console.log("PARETO_RPC "+op+" HTTP "+result.status);throw Error("Cache service unavailable");}const data=await result.json();if(!data||typeof data!=="object")throw Error("Invalid response");return data;
}
async function publish(l:any,payload:any,now:Date){
 const snapshot=officialDashboard(payload,now);
 const u=snapshot.universeDaily;
 // Persist the exact unresolved symbols alongside the receipt and expose a bounded
 // diagnostic on the dashboard. Schedule health and data readiness remain separate.
 const backlog=technicalBacklog(u,NATIVE_CORE,payload.technicalRefresh,now,payload.entries?.["market-pilot"]?.value?.history??{});
 payload.technicalRefresh=backlog;
 Object.assign(snapshot,{collectionWatchdog:{...snapshot.collectionWatchdog,dataStatus:backlog.status,session:backlog.session,requiredGaps:backlog.requiredGaps,coreReady:backlog.coreReady,coreTotal:backlog.coreTotal,gaps:backlog.gaps}});
 await stage("TECHNICAL_COVERAGE",backlog.status,"native core D20/D50 "+backlog.coreReady+"/"+backlog.coreTotal+" · stored histories "+u.coverage.stored+"/"+u.coverage.total+" · gaps "+backlog.requiredGaps+" · session "+u.session);
 const native=sharedMarket(snapshot,[],null,+now);Object.assign(snapshot,{sharedMarket:native});
 let preparation:any={status:"UNAVAILABLE"};
 try{
 const context=await call("research_context");
 // Pareto acquires its own prices and histories. Historical PowerStack data
 // is not an active source, not a completeness prerequisite, and not fetched.
 const archive=readEarningsArchive(context.earnings,now);
 if(archive.rows.length&&Buffer.byteLength(JSON.stringify({...payload,earningsArchive:archive.rows}))<=7000000){payload.earningsArchive=archive.rows;Object.assign(snapshot,{earningsArchive:archive});}
 const prepared=prepareHostedPacket(snapshot,context,now);
 const candidate={...payload,researchPacket:{version:1,...prepared}};
 if(Buffer.byteLength(JSON.stringify(candidate))<=7000000){
 Object.assign(payload,{researchPacket:candidate.researchPacket});
 preparation={status:"PREPARED_LOCAL_ONLY",asOf:now.toISOString(),hash:prepared.hash,sources:prepared.packet.sources.length,measurements:prepared.packet.measurements.length,priorTheses:prepared.packet.theses.length,gaps:prepared.packet.gaps,relationshipCoverage:prepared.relationshipReview.coverage,thesisChangeCoverage:prepared.thesisChangeReview.coverage,opportunityCoverage:prepared.opportunityReview.coverage};
 }else preparation={status:"SIZE_LIMIT"};
 }catch{}
 Object.assign(snapshot,{researchPreparation:preparation});
 console.log(JSON.stringify({lane:"research_preparation",status:preparation.status,sources:preparation.sources??null,priorTheses:preparation.priorTheses??null}));
 // JSONB textual storage is larger than compact JSON; reserve headroom for both DB and Edge ceilings.
 const payloadBytes=Buffer.byteLength(JSON.stringify(payload)),snapshotBytes=Buffer.byteLength(JSON.stringify(snapshot));
 if(snapshotBytes>2650000||payloadBytes+snapshotBytes>9900000)throw Error("Snapshot or combined request capacity preflight");
 await stage("PUBLICATION","ATTEMPTED","payload bytes "+payloadBytes+" · snapshot bytes "+snapshotBytes);
 const r=await call("commit_dashboard",{lease:l.lease,revision:l.revision,payload,snapshot});if(r.status!=="COMMITTED"||r.revision!==l.revision+1)throw Error("Commit rejected");
 await stage("PUBLICATION","COMMITTED","revision "+r.revision+" · grouped closes "+snapshot.universeDaily.coverage.prices+"/"+snapshot.universeDaily.coverage.total+" · native daily EMA "+snapshot.universeDaily.coverage.native+"/"+snapshot.universeDaily.coverage.total+" · projected daily EMA "+snapshot.universeDaily.coverage.projected+" · D/W/M 50 EMA ready "+(["D","W","M"] as const).map(f=>{const c=snapshot.universeDaily.frameCoverage[f]?.[50];return f+":"+(c?.native??0)+" native/"+(c?.provisional??0)+" provisional";}).join(" · ")+" · daily Stoch RSI "+snapshot.universeDaily.momentumCoverage.native+" native/"+snapshot.universeDaily.momentumCoverage.provisional+" provisional/"+snapshot.universeDaily.momentumCoverage.unavailable+" unavailable · shared prices "+native.coverage.current+"/"+native.coverage.total+" · preparation "+preparation.status);
 const verify=await call("check");if(verify.status!=="CONNECTED"||!Number.isSafeInteger(verify.revision)||verify.revision<r.revision)throw Error("Commit readback failed");
 await stage("CACHE_READBACK","VERIFIED","revision "+verify.revision);

 return r;
}
async function seedIfPending(){
 const l=await call("acquire_seed");
 if(l.status==="NO_PENDING_SEED"||l.status==="DEFERRED")return false;
 if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision))throw Error("Invalid seed lease");
 const now=new Date();
 if(l.seed?.kind==="FINANCIAL_STRESS_REFRESH"){
  if(!/^stress-refresh-[0-9]{8}-[0-9]{4}$/.test(l.seed.id??"")||Object.keys(l.seed).sort().join(",")!=="id,kind")throw Error("Invalid stress refresh seed");
  const result=await collectKeylessMacro(l.payload,fetch,now,undefined,true);
  const status=result.statuses.financialStress??"UNKNOWN";
  const next={...result.cache,connectorSeedId:l.seed.id};
  await stage("FINANCIAL_STRESS",status,"Dedicated keyless source refresh; no paid market requests");
  await publish(l,next,now);
  return true;
 }
 if(l.seed?.kind==="OFFICIAL_FUNDAMENTALS_REFRESH"){
  if(!/^fundamentals-refresh-[0-9]{8}-[0-9]{4}$/.test(l.seed.id??"")||!["id,kind","id,kind,limit"].includes(Object.keys(l.seed).sort().join(","))||l.seed.limit!==undefined&&(!Number.isInteger(l.seed.limit)||l.seed.limit<3||l.seed.limit>12))throw Error("Invalid fundamentals refresh seed");
  await writeFile(join(dir,"official-cache.json"),JSON.stringify(l.payload),{mode:0o600});
  const receipt=await officialRefresh(dir,process.env,fetch,()=>new Date(),Date.now()+120000,"fundamentals",false,l.seed.limit??3);
  const next=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
  await stage("OFFICIAL_FUNDAMENTALS",receipt.results.some(r=>r.status==="CONTACT_REQUIRED")?"CONTACT_REQUIRED":receipt.results.some(r=>["UPDATED","UNCHANGED","CACHED"].includes(r.status))?"COLLECTED":"PARTIAL",receipt.results.map(r=>r.id+" "+r.status+(r.reason?" ("+r.reason+")":"")).join(" · "));
  console.log(JSON.stringify({lane:"official_fundamentals",checkedAt:receipt.asOf,sources:receipt.results}));
  const committed=await publish(l,{...next,connectorSeedId:l.seed.id},new Date());
  const coverage=officialDashboard(next,new Date()).fundamentalsCollection;
  await stage("FUNDAMENTALS_READBACK",coverage.status,"revision "+committed.revision+" · issuer coverage "+coverage.covered+"/"+coverage.expected+" · missing "+coverage.missing.length);
  if(receipt.results.some(r=>r.status==="CONTACT_REQUIRED"))console.log("::warning::SEC_USER_AGENT missing or invalid; no issuer collection succeeded.");
  return true;
 }
 if(l.seed?.kind==="OFFICIAL_MACRO_REFRESH"){
  if(!/^macro-refresh-[0-9]{8}-[0-9]{4}$/.test(l.seed.id??"")||Object.keys(l.seed).sort().join(",")!=="id,kind")throw Error("Invalid macro refresh seed");
  await writeFile(join(dir,"official-cache.json"),JSON.stringify(l.payload),{mode:0o600});
  const receipt=await officialRefresh(dir,process.env,fetch,()=>new Date(),Date.now()+210000,true);
  const next=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
  await stage("OFFICIAL_MACRO","CHECKED",receipt.results.filter(r=>/^(treasury|DFII(?:5|7|10|20|30)$|T5YIE$|T10YIE$|T5YIFR$|DGS5$|GS2$|EXPINF2YR$|DFEDTARU|BAML|de2y|jgb2y)/.test(r.id)).map(r=>r.id+" "+r.status+(r.reason?" ("+r.reason+")":"")).join(" · "));
  const rateReceipt=receipt.results.filter(r=>/^(treasury|DFII|T5YIE|T10YIE|T5YIFR|DGS5|GS2|EXPINF2YR)/.test(r.id));
  console.log(JSON.stringify({lane:"official_macro_rates",checkedAt:receipt.asOf,sources:rateReceipt.map(r=>({id:r.id,status:r.status,reason:r.reason??null}))}));
  await publish(l,{...next,connectorSeedId:l.seed.id,officialReceipt:receipt},new Date());
  return true;
 }
 const seed=importMarketSeed(l.payload,l.seed,now);
 const r=await publish(l,seed.payload,now);
 console.log(JSON.stringify({status:r.status,revision:r.revision,lane:"connector_seed",results:seed.results}));
 return true;
}
let mode=process.env.PARETO_PERSIST_MODE??"check";
const scheduled=process.env.GITHUB_EVENT_NAME==="schedule";
const recoveryTrigger=scheduled&&isRecoveryCron(process.env.PARETO_SCHEDULE_CRON);
const latePrimaryTarget=scheduled&&!recoveryTrigger?latePrimaryRecoveryTarget(runStart,runAttempt,Date.now(),process.env.PARETO_SCHEDULE_CRON):null;
const recovery=recoveryTrigger||latePrimaryTarget!==null;
const exactRecoveryTarget=recoveryTrigger?recoveryTargetSlot(runStart,runAttempt,Date.now(),process.env.PARETO_SCHEDULE_CRON):null;
const recoveryTarget=exactRecoveryTarget??(recoveryTrigger?delayedRecoveryTarget(runStart,runAttempt,Date.now(),process.env.PARETO_SCHEDULE_CRON):latePrimaryTarget);
const activation=marketActivation(),bulkActivation=bulkMarketActivation();
console.log(JSON.stringify({lane:"market_activation",...activation,bulk:bulkActivation}));
const dir=await mkdtemp(join(tmpdir(),"pareto-oidc-"));
try{
 await stage("INVOCATION",mode==="xwire"?"X_WIRE_ONLY":recovery?"RECOVERY_CHECK":mode==="check"?"MAINTENANCE_ONLY":"COLLECT");
 if(recovery){
  // Fail closed when the exact recovery trigger, approvals or private readback are unavailable.
  let decision="UNVERIFIED";
  if(recoveryTarget&&mode==="collect"&&process.env.PARETO_OFFICIAL_APPROVED==="yes"&&(activation.eligible||bulkActivation.eligible)){
   decision=collectionRecoveryDecision(await call("check"),recoveryTarget,Date.now(),expectedHomeEtfSession(new Date()));
  }
  await stage("RECOVERY",decision,recoveryTarget?recoveryTarget+(exactRecoveryTarget?" · exact":latePrimaryTarget?" · late-primary conditional recovery":" · delayed-trigger recovery"):"unknown slot");
  if(decision!=="RECOVER")mode="recovery_skip";
 }
 if(mode==="xwire"){
  if(process.env.PARETO_OFFICIAL_APPROVED!=="yes"||process.env.PARETO_X_AUTO==="no")throw Error("X collection not approved");
  let l=await call("acquire_x");
  if(l.status==="DEFERRED"&&l.reason==="LEASE"){await stage("X_LEASE","RETRY_ONCE");await new Promise(r=>setTimeout(r,30000));l=await call("acquire_x");}
  if(l.status==="DEFERRED"){await stage("X_LEASE","DEFERRED",l.reason==="LEASE"?"LEASE":"COOLDOWN");}
  else{
   if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision))throw Error("Invalid X lease");
   const x=await collectHostedX({xHosted:l.xHosted??{}},process.env,fetch);
   const view=readHostedX(x.cache,new Date());
   const hosted={posts:view.posts,attempts:view.attempts,blockedUntil:x.cache?.xHosted?.blockedUntil??null};
   await stage("X_WIRE",x.status,"requests "+x.requests+" · acquired "+("acquired" in x?x.acquired:0)+" · failed "+("failed" in x?x.failed:0));
   const r=await call("commit_x",{lease:l.lease,revision:l.revision,xHosted:hosted,xWire:view});
   if(r.status!=="COMMITTED"||r.revision!==l.revision+1)throw Error("X commit rejected");
   const verify=await call("check");if(verify.status!=="CONNECTED"||verify.revision<r.revision)throw Error("X commit readback failed");
   await stage("X_CACHE_READBACK","VERIFIED","revision "+r.revision);
  }
 }
 else if(mode==="recovery_skip"){/* no provider, lease, seed or enrichment calls */}
 else if(mode==="check"){await seedIfPending();const r=await call("check");if(r.status!=="CONNECTED"||!Number.isSafeInteger(r.revision))throw Error("Check rejected");console.log(JSON.stringify({status:r.status,revision:r.revision,committedAt:r.committedAt}));}
 else if(mode==="collect"&&process.env.PARETO_OFFICIAL_APPROVED==="yes"){
 // A delayed/retired cron may execute after the exchange close but before
 // grouped EOD is released. Do not spend a shared market reservation then.
 // Official collection remains eligible; manual dispatches must also respect grouped release timing.
 const admissionNow=new Date(),completed=expectedHomeEtfSession(admissionNow);
 const waitingForGrouped=bulkActivation.eligible&&!!completed&&!groupedReleaseDue(completed,admissionNow);
 // Preserve the next post-close market reservation: GitHub may deliver an old
 // afternoon/evening trigger overnight MYT, when the next US grouped close is
 // not yet due. Official-only work remains eligible; manual collection also waits for grouped release.
 const mytMinute=(admissionNow.getUTCHours()*60+admissionNow.getUTCMinutes()+480)%1440;
 const overnightScheduled=scheduled&&mytMinute<9*60+35;
 const requestMarket=(activation.eligible||bulkActivation.eligible)&&!waitingForGrouped&&!overnightScheduled;
 if(overnightScheduled)await stage("MARKET_ADMISSION","DEFERRED","PRESERVE_POST_CLOSE_RESERVATION");
 else if(waitingForGrouped)await stage("MARKET_ADMISSION","WAITING_PROVIDER_EOD",completed??"");
 let l=await call("acquire_lanes",{market:requestMarket});
 // One bounded retry for an active maintenance lease; no provider calls before admission.
 if(l.status==="DEFERRED"&&l.reason==="LEASE"){await stage("LEASE","RETRY_ONCE");await new Promise(r=>setTimeout(r,30000));l=await call("acquire_lanes",{market:requestMarket});}
 if(l.status==="DEFERRED"){const reason=l.reason==="LEASE"?"LEASE":l.reason==="NOT_DUE_OR_BUDGET"?"NOT_DUE_OR_BUDGET":"UNKNOWN";await stage("LEASE","DEFERRED",reason);console.log("::warning::Collection deferred ("+reason+"); no acquisition claimed.");}
 else{
 if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision)||!l.payload||typeof l.payload!=="object"||Array.isArray(l.payload))throw Error("Invalid lease");
 if(typeof l.officialDue!=="boolean"||typeof l.marketDue!=="boolean"||!l.officialDue&&!l.marketDue)throw Error("Invalid due lanes");
 await stage("LEASE","ACQUIRED","market "+l.marketDue+" · official "+l.officialDue);
 let official=repackPrivateMarketCache(l.payload,new Date()).payload,receipt:{asOf:string;results:{id:string;status:string}[]}={asOf:new Date().toISOString(),results:[]};
 let market:{cache:any;receipt:{status:string;attempts:number|null;results:{id:string;status:string}[]}}={cache:official,receipt:{status:activation.requested&&!activation.eligible?activation.status:"NOT_RUN",attempts:0,results:[]}};
 // Collect the broad completed-close lane before individual history and macro requests.
 let bulkStatus=l.marketDue?bulkActivation.status:"NOT_DUE",bulkDetail="";
 if(l.marketDue&&bulkActivation.eligible){try{const b=await collectBulkMarket(market.cache,process.env,fetch);market.cache=b.cache;bulkStatus=b.status;bulkDetail=[b.session,b.reason].filter(Boolean).join(" · ");}catch{bulkStatus="FAILED";bulkDetail="COLLECTOR_EXCEPTION";}}
 await stage("GROUPED_CLOSES",bulkStatus,bulkDetail);
 // Preserve the admitted market cache and run the existing release-sensitive sources
 // before optional feeds, SEC enrichment or slower history requests. Same lease,
 // same source cooldowns; no new schedule or paid market request.
 let earlyReleaseReceipt:{asOf:string;results:{id:string;status:string;reason?:string}[]} | null=null;
 if(l.officialDue){
  const retained=market.cache;
  try{
   await writeFile(join(dir,"official-cache.json"),JSON.stringify(retained),{mode:0o600});
   earlyReleaseReceipt=await officialRefresh(dir,process.env,fetch,()=>new Date(),Math.min(workerStarted+105000,Date.now()+85000),"releases",true);
   const refreshed=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));if(refreshed.version!==1)throw Error("Invalid release cache");
   market.cache=refreshed;
   await stage("RELEASE_PRIORITY",earlyReleaseReceipt.results.length?"CHECKED":"NOT_DUE",earlyReleaseReceipt.results.map(r=>r.id+" "+r.status+(r.reason?" ("+r.reason+")":"")).join(" · "));
  }catch{market.cache=retained;earlyReleaseReceipt=null;await stage("RELEASE_PRIORITY","FAILED");}
 }
 // Native history is a primary acquisition, not optional enrichment.
 // Run once under the same market reservation, immediately after release
 // priority and before SEC, social, breadth and industry discovery.
 if(l.marketDue&&activation.eligible){try{market=await collectHostedMarket(market.cache,process.env,fetch,()=>new Date(),recovery);}catch{market={cache:market.cache,receipt:{status:"FAILED",attempts:null,results:[]}};}}
 await stage("INDIVIDUAL_MARKET",market.receipt.status,"attempts "+(market.receipt.attempts??"unknown"));
 // One bounded SEC batch after admitted market acquisition; no duplicate batch in full refresh.
 let fundamentalsAttempted=false;
 if(l.officialDue&&!recovery&&Date.now()-workerStarted<145000){
  const retained=market.cache;
  try{
   await writeFile(join(dir,"official-cache.json"),JSON.stringify(retained),{mode:0o600});
   const fr=await officialRefresh(dir,process.env,fetch,()=>new Date(),Math.min(workerStarted+145000,Date.now()+75000),"fundamentals");
   const updated=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));if(updated.version!==1)throw Error("Invalid fundamentals cache");
   market.cache=updated;fundamentalsAttempted=true;
   const blocked=fr.results.some(r=>r.status==="CONTACT_REQUIRED"),good=fr.results.some(r=>["UPDATED","UNCHANGED","CACHED"].includes(r.status)),due=fr.results.every(r=>r.status==="NOT_DUE");
   await stage("OFFICIAL_FUNDAMENTALS",blocked?"CONTACT_REQUIRED":good?"COLLECTED":due?"NOT_DUE":"PARTIAL",fr.results.map(r=>r.id+" "+r.status+(r.reason?" ("+r.reason+")":"")).join(" · "));
   if(blocked)console.log("::warning::SEC_USER_AGENT missing or invalid; issuer facts not acquired. See fundamentals setup in repository docs.");
  }catch{market.cache=retained;fundamentalsAttempted=true;await stage("OFFICIAL_FUNDAMENTALS","FAILED");}
 }else if(l.officialDue)await stage("OFFICIAL_FUNDAMENTALS","DEFERRED",recovery?"Recovery slot reserved for original lane":"TIME_BUDGET");
 // Yield differentials are essential desk evidence, ahead of optional research.
 if(yieldHistoryDue(l.officialDue,recovery,latePrimaryTarget!==null,Date.now()-workerStarted)){try{const y=await collectOfficialYieldHistory(market.cache,fetch,new Date());market.cache=y.cache;await stage("SOVEREIGN_YIELDS","CHECKED",Object.entries(y.statuses).map(([a,b])=>a+" "+b).join(" · ")||"NOT_DUE");}catch{await stage("SOVEREIGN_YIELDS","FAILED");}}
 else if(l.officialDue&&(!recovery||latePrimaryTarget!==null))await stage("SOVEREIGN_YIELDS","DEFERRED","TIME_BUDGET");
 // Financial-stress and macro evidence take priority over optional social popularity scans.
 if(!recovery&&Date.now()-workerStarted<180000){try{const k=await collectKeylessMacro(market.cache,fetch,new Date(),process.env.SEC_USER_AGENT,!l.officialDue);market.cache=k.cache;await stage(l.officialDue?"KEYLESS_MACRO":"FINANCIAL_STRESS","CHECKED",Object.entries(k.statuses).map(([a,b])=>a+" "+b).join(" · "));}catch{await stage(l.officialDue?"KEYLESS_MACRO":"FINANCIAL_STRESS","FAILED");}}
 else if(!recovery&&l.officialDue)await stage("KEYLESS_MACRO","DEFERRED","TIME_BUDGET");
 if((l.marketDue||l.officialDue)&&Date.now()-workerStarted<300000){try{const breadth=await collectIndexBreadth(market.cache,fetch,new Date());market.cache=breadth.cache;await stage("INDEX_BREADTH",breadth.status);}catch{await stage("INDEX_BREADTH","FAILED");}}
 else if(l.marketDue||l.officialDue)await stage("INDEX_BREADTH","DEFERRED","TIME_BUDGET");
 // Optional RSS follows primary close and native-history acquisition.
 if(!scheduled&&!recovery&&Date.now()-workerStarted<350000){try{const rss=await collectIndustryRss(market.cache,fetch,new Date());market.cache=rss.cache;await stage("INDUSTRY_RSS",rss.status,Object.entries(rss.statuses).map(([id,status])=>id+" "+status).join(" · "));}catch{await stage("INDUSTRY_RSS","FAILED");}}
 else if(!recovery)await stage("INDUSTRY_RSS",scheduled?"ON_DEMAND":"DEFERRED",scheduled?"Focused scheduled desk":"TIME_BUDGET");

 if(l.officialDue){
  const retained=market.cache;
  try{await writeFile(join(dir,"official-cache.json"),JSON.stringify(retained),{mode:0o600});
  receipt=await officialRefresh(dir,process.env,fetch,()=>new Date(),Math.min(workerStarted+390000,Date.now()+210000),false,fundamentalsAttempted||recovery);
  const refreshed=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));if(refreshed.version!==1)throw Error("Invalid refreshed cache");market.cache=refreshed;}
  catch{market.cache=retained;receipt={asOf:new Date().toISOString(),results:[{id:"official_lane",status:"FAILED"}]};}
 }
 // Do not lose the actual early attempt outcomes behind later cached/cooldown entries.
 if(earlyReleaseReceipt?.results.length){
  const merged=new Map(earlyReleaseReceipt.results.map(r=>[r.id,r]));
  for(const r of receipt.results){const earlier=merged.get(r.id);if(!earlier||!["CACHED","RETAINED_UNAVAILABLE","UNAVAILABLE","DEFERRED_TIME_BUDGET"].includes(r.status)||earlier.status==="DEFERRED_TIME_BUDGET")merged.set(r.id,r);}
  receipt={asOf:receipt.asOf,results:[...merged.values()]};
 }
 if(l.officialDue){try{const e=await collectEcbReference(market.cache,fetch,new Date());market.cache=e.cache;await stage("ECB_REFERENCE_FX",e.status);}catch{await stage("ECB_REFERENCE_FX","FAILED");}}
 if(!scheduled&&l.officialDue&&Date.now()-workerStarted<390000){try{const p=await collectPublicOpportunities(market.cache,fetch,new Date());market.cache=p.cache;await stage("PUBLIC_OPPORTUNITIES","CHECKED",Object.entries(p.statuses).map(([k,v])=>k+" "+v).join(" · "));}catch{await stage("PUBLIC_OPPORTUNITIES","FAILED");}}
 if(!scheduled&&l.officialDue&&Date.now()-workerStarted<390000){try{const q=await collectOfficialExtensions(market.cache,fetch,new Date(),process.env.SEC_USER_AGENT);market.cache=q.cache;await stage("OFFICIAL_EXTENSIONS","CHECKED",Object.entries(q.statuses).map(([k,v])=>k+" "+v).join(" · "));}catch{await stage("OFFICIAL_EXTENSIONS","FAILED");}}
 if(!scheduled&&(l.marketDue||l.officialDue)&&!recovery&&Date.now()-workerStarted<350000){try{const p=await collectPizzinoBtc(market.cache,fetch,new Date());market.cache=p.cache;await stage("PIZZINO_BTC",p.status);}catch{await stage("PIZZINO_BTC","FAILED");}}
 if(!scheduled&&l.officialDue&&!recovery&&Date.now()-workerStarted<365000){try{const q=await collectQuantPublic(market.cache,fetch,new Date());market.cache=q.cache;await stage("QUANT_PUBLIC","CHECKED",Object.entries(q.status).map(([a,b])=>a+" "+b).join(" · "));}catch{await stage("QUANT_PUBLIC","FAILED");}}
 await stage("OFFICIAL_MACRO",l.officialDue?"ATTEMPTED":"NOT_DUE","receipts "+receipt.results.length+" · unavailable/deferred "+receipt.results.filter(r=>!["CACHED","UPDATED","UNCHANGED"].includes(r.status)).length);
  // Optional licensed news discovery uses existing private lane and remaining time budget.
 if(!scheduled&&!recovery&&Date.now()-workerStarted<365000){try{const n=await collectStocktwitsNews(market.cache,process.env,fetch,new Date());market.cache=n.cache;await stage("STOCKTWITS_NEWS",n.status);}catch{await stage("STOCKTWITS_NEWS","FAILED");}}

 // Reddit popularity is exploratory, not an essential scheduled input. Keep the existing approved manual path only.
 if(!recovery&&process.env.GITHUB_EVENT_NAME==="workflow_dispatch"&&Date.now()-workerStarted<365000){try{const social=await collectKeylessSocial(market.cache,fetch,new Date());market.cache=social.cache;await stage("KEYLESS_SOCIAL","CHECKED",Object.entries(social.statuses).map(([k,v])=>k+" "+v).join(" · "));}catch{await stage("KEYLESS_SOCIAL","FAILED");}}
 else if(!recovery)await stage("KEYLESS_SOCIAL",scheduled?"ON_DEMAND":"DEFERRED",scheduled?"Scheduled popularity scans disabled":"TIME_BUDGET");

  // X Wire has its own two-hour lease-backed lane; macro does not duplicate it.
 const now=new Date(),health=collectionHealth(receipt,market.receipt,now);
 if(recovery)await stage("RECOVERY_OUTCOME",l.marketDue&&typeof market.receipt.attempts==="number"&&market.receipt.attempts>0?"MARKET_ATTEMPTED":"MARKET_NOT_ATTEMPTED",!requestMarket?"PROVIDER_WINDOW_OR_APPROVAL":!l.marketDue?"MARKET_ADMISSION_DEFERRED_QUOTA_OR_COOLDOWN":market.receipt.attempts===0?"NO_ELIGIBLE_HISTORY_REQUESTS":"Individual history attempts recorded");
 const payload={...market.cache,scheduledCollection:recovery&&recoveryTarget?recordRecoveryCollection(l.payload.scheduledCollection,recoveryTarget,now,market.receipt,bulkStatus,runId,l.marketDue&&typeof market.receipt.attempts==="number"&&market.receipt.attempts>0):recordScheduledCollection(l.payload.scheduledCollection,process.env.GITHUB_EVENT_NAME??"",now,l.officialDue,l.marketDue,receipt,market.receipt,bulkStatus,{startedAt:runStart,attempt:runAttempt,runId,cron:process.env.PARETO_SCHEDULE_CRON}),bulkReceipt:l.marketDue?{status:bulkStatus,asOf:now.toISOString()}:l.payload.bulkReceipt??null,collectionHealth:health,officialReceipt:l.officialDue?receipt:l.payload.officialReceipt??l.payload.receipt??null,marketReceipt:l.marketDue?{...market.receipt,asOf:now.toISOString()}:l.payload.marketReceipt??null,automation:{asOf:now.toISOString(),marketScheduled:activation.scheduledOptIn,marketCredential:activation.credential,bulkConfigured:bulkActivation.configured,bulkRequested:bulkActivation.requested,bulkRequestCap24h:4,marketRequestCap24h:24,officialCooldownHours:6,marketMinimumMinutes:30,scheduledChecksPerDay:3,scheduleTimesMYT:COLLECTION_SCHEDULE_MYT,recoveryChecksPerDay:3,recoveryCheckTimesMYT:COLLECTION_RECOVERY_MYT,scheduleDays:"DAILY_INCLUDING_WEEKENDS",scope:"DAILY_WEEKLY_RESEARCH"}};
 const r=await publish(l,payload,now);
 console.log(JSON.stringify({status:r.status,revision:r.revision,coverage:health.status,receipt,market:market.receipt,bulkStatus}));
 }
 // Optional shared enrichment and staged maintenance cannot gate primary acquisition.
 if(!recovery&&Date.now()-workerStarted<420000){ try{const creator=await call("creator_refresh");console.log(JSON.stringify({lane:"shared_creator_feed",status:creator.status,records:creator.records??null,reviewed:creator.reviewed??null}));}catch{console.log(JSON.stringify({lane:"shared_creator_feed",status:"UNAVAILABLE"}));}
 try{const thesis=await call("thesis_refresh");console.log(JSON.stringify({lane:"shared_thesis_memory",status:thesis.status,versions:thesis.versions??null,stories:thesis.stories??null}));}catch{console.log(JSON.stringify({lane:"shared_thesis_memory",status:"UNAVAILABLE"}));}
 }else await stage("SHARED_ENRICHMENT","DEFERRED_TIME_BUDGET");
 if(!recovery&&Date.now()-workerStarted<420000&&l.reason!=="LEASE"){try{await seedIfPending();}catch{await stage("PENDING_SEED","FAILED");console.log("::warning::Pending seed could not be applied; primary collection result retained.");}}
 }else throw Error("Explicit collection approval required");
}catch{console.error("::error::Private cache operation failed at "+phase+"; no raw credentials or content logged.");await stage(phase,"FAILED");process.exitCode=1;}
finally{await rm(dir,{recursive:true,force:true});}
