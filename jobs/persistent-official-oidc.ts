import {recordScheduledCollection} from "../research/collection-watchdog.ts";
import {repackPrivateMarketCache} from "./private-cache-repack.ts";
import {collectHostedX} from "./hosted-x-wire.ts";
import {marketActivation,bulkMarketActivation} from "../runtime/credentials.ts";
import {importMarketSeed} from "./market-seed.ts";
import {prepareHostedPacket} from "../research/hosted-packet.ts";
import {collectionHealth} from "../research/collection-health.ts";
import {collectHostedMarket} from "./hosted-market-pilot.ts";
import {collectBulkMarket} from "../collectors/massive-bulk-market.ts";
import {officialDashboard} from "../research/official-dashboard.ts";
import {readEarningsArchive} from "../core/earnings-archive.ts";
import {readPowerTape,sharedMarket,sanitizeLedger,needsSharedFallback} from "../web/shared-market.js";
import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {officialRefresh} from "./official-refresh.ts";
import {AUDIENCE} from "../storage/oidc-auth.ts";
const ENDPOINT="https://qdtlrfgxpsnxajiptrno.supabase.co/functions/v1/pareto-official-cache";
async function call(op:string,args:Record<string,unknown>={}){
 const request=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,secret=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(!request||!secret)throw Error("GitHub identity unavailable");
 const u=new URL(request);if(u.protocol!=="https:")throw Error("Invalid identity URL");u.searchParams.set("audience",AUDIENCE);
 const r=await fetch(u,{headers:{Authorization:"Bearer "+secret},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Identity unavailable");const token=(await r.json()).value;if(typeof token!=="string"||token.length>16000)throw Error("Invalid identity");
 const result=await fetch(ENDPOINT,{method:"POST",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({op,...args}),redirect:"error",signal:AbortSignal.timeout(25000)});
 if(!result.ok)throw Error("Cache service unavailable");const data=await result.json();if(!data||typeof data!=="object")throw Error("Invalid response");return data;
}
async function publish(l:any,payload:any,now:Date){
 const snapshot=officialDashboard(payload,now);
 const native=sharedMarket(snapshot,[],null,+now);Object.assign(snapshot,{sharedMarket:native});
 let preparation:any={status:"UNAVAILABLE"};
 try{
 const context=await call("research_context");
 const sessions=snapshot.bulkMarket.sessions,expected=snapshot.expectedSession;
 const retained=payload.sharedPowerTape;
 const due=retained?.session!==expected||!retained?.tape||Date.parse(retained.attemptAt)<=+now-6*3600000;
 let tape=retained?.session===expected?retained.tape:null;
 if(needsSharedFallback(native)&&expected&&due&&(!retained?.attemptAt||Date.parse(retained.attemptAt)<=+now-6*3600000||retained.session!==expected)){const next=await readPowerTape(expected,fetch,+now);tape=next??tape;const candidate={session:expected,attemptAt:now.toISOString(),tape};if(Buffer.byteLength(JSON.stringify({...payload,sharedPowerTape:candidate}))<=2570000)payload.sharedPowerTape=candidate;}
 const ledger=sanitizeLedger(context.sharedMarket??[],expected,sessions);
 if(needsSharedFallback(native))Object.assign(snapshot,{sharedMarket:sharedMarket(snapshot,ledger,tape,+now),sharedPowerTape:tape,sharedLedger:ledger});
 const archive=readEarningsArchive(context.earnings,now);
 if(archive.rows.length&&Buffer.byteLength(JSON.stringify({...payload,earningsArchive:archive.rows}))<=2600000){payload.earningsArchive=archive.rows;Object.assign(snapshot,{earningsArchive:archive});}
 const prepared=prepareHostedPacket(snapshot,context,now);
 const candidate={...payload,researchPacket:{version:1,...prepared}};
 if(Buffer.byteLength(JSON.stringify(candidate))<=2600000){
 Object.assign(payload,{researchPacket:candidate.researchPacket});
 preparation={status:"PREPARED_LOCAL_ONLY",asOf:now.toISOString(),hash:prepared.hash,sources:prepared.packet.sources.length,measurements:prepared.packet.measurements.length,priorTheses:prepared.packet.theses.length,gaps:prepared.packet.gaps,relationshipCoverage:prepared.relationshipReview.coverage,thesisChangeCoverage:prepared.thesisChangeReview.coverage,opportunityCoverage:prepared.opportunityReview.coverage};
 }else preparation={status:"SIZE_LIMIT"};
 }catch{}
 Object.assign(snapshot,{researchPreparation:preparation});
 console.log(JSON.stringify({lane:"research_preparation",status:preparation.status,sources:preparation.sources??null,priorTheses:preparation.priorTheses??null}));
 const r=await call("commit_dashboard",{lease:l.lease,revision:l.revision,payload,snapshot});if(r.status!=="COMMITTED"||r.revision!==l.revision+1)throw Error("Commit rejected");

 return r;
}
async function seedIfPending(){
 const l=await call("acquire_seed");
 if(l.status==="NO_PENDING_SEED"||l.status==="DEFERRED")return false;
 if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision))throw Error("Invalid seed lease");
 const now=new Date(),seed=importMarketSeed(l.payload,l.seed,now);
 const r=await publish(l,seed.payload,now);
 console.log(JSON.stringify({status:r.status,revision:r.revision,lane:"connector_seed",results:seed.results}));
 return true;
}
const mode=process.env.PARETO_PERSIST_MODE??"check";
const activation=marketActivation(),bulkActivation=bulkMarketActivation();
console.log(JSON.stringify({lane:"market_activation",...activation,bulk:bulkActivation}));
const dir=await mkdtemp(join(tmpdir(),"pareto-oidc-"));
try{
 if(mode==="check"){await seedIfPending();const r=await call("check");if(r.status!=="CONNECTED"||!Number.isSafeInteger(r.revision))throw Error("Check rejected");console.log(JSON.stringify({status:r.status,revision:r.revision,committedAt:r.committedAt}));}
 else if(mode==="collect"&&process.env.PARETO_OFFICIAL_APPROVED==="yes"){
 try{const creator=await call("creator_refresh");console.log(JSON.stringify({lane:"shared_creator_feed",status:creator.status,records:creator.records??null,reviewed:creator.reviewed??null}));}catch{console.log(JSON.stringify({lane:"shared_creator_feed",status:"UNAVAILABLE"}));}
 try{const thesis=await call("thesis_refresh");console.log(JSON.stringify({lane:"shared_thesis_memory",status:thesis.status,versions:thesis.versions??null,stories:thesis.stories??null}));}catch{console.log(JSON.stringify({lane:"shared_thesis_memory",status:"UNAVAILABLE"}));}
 await seedIfPending();
 const l=await call("acquire_lanes",{market:activation.eligible||bulkActivation.eligible});if(l.status==="DEFERRED")console.log(JSON.stringify({status:"DEFERRED",reason:l.reason??"NOT_DUE"}));
 else{
 if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision)||!l.payload||typeof l.payload!=="object"||Array.isArray(l.payload))throw Error("Invalid lease");
 if(typeof l.officialDue!=="boolean"||typeof l.marketDue!=="boolean"||!l.officialDue&&!l.marketDue)throw Error("Invalid due lanes");
 let official=repackPrivateMarketCache(l.payload,new Date()).payload,receipt:{asOf:string;results:{id:string;status:string}[]}={asOf:new Date().toISOString(),results:[]};
 if(l.officialDue){
 await writeFile(join(dir,"official-cache.json"),JSON.stringify(official),{mode:0o600});
 try{receipt=await officialRefresh(dir,process.env,fetch);official=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));}
 catch{receipt={asOf:new Date().toISOString(),results:[{id:"official_lane",status:"FAILED"}]};}
 }
 if(official.version!==1)throw Error("Official cache not initialized");
 let market:{cache:any;receipt:{status:string;attempts:number|null;results:{id:string;status:string}[]}}={cache:official,receipt:{status:activation.requested&&!activation.eligible?activation.status:"NOT_RUN",attempts:0,results:[]}};
 if(l.marketDue&&activation.eligible){try{market=await collectHostedMarket(official,process.env,fetch);}catch{market={cache:official,receipt:{status:"FAILED",attempts:null,results:[]}};}}
 let bulkStatus=bulkActivation.status;
 if(l.marketDue&&bulkActivation.eligible){try{const b=await collectBulkMarket(market.cache,process.env,fetch);market.cache=b.cache;bulkStatus=b.status;}catch{bulkStatus="FAILED";}}
 if(l.officialDue){try{const x=await collectHostedX(market.cache,process.env,fetch);market.cache=x.cache;console.log(JSON.stringify({lane:"x_wire",status:x.status,requests:x.requests,...("successful" in x?{successful:x.successful,failed:x.failed,deferred:x.deferred,truncated:x.truncated,acquired:x.acquired}:{})}));}catch{console.log(JSON.stringify({lane:"x_wire",status:"UNAVAILABLE"}));}}
 const now=new Date(),health=collectionHealth(receipt,market.receipt,now);
 const payload={...market.cache,scheduledCollection:recordScheduledCollection(l.payload.scheduledCollection,process.env.GITHUB_EVENT_NAME??"",now,l.officialDue,l.marketDue,receipt,market.receipt,bulkStatus),bulkReceipt:l.marketDue?{status:bulkStatus,asOf:now.toISOString()}:l.payload.bulkReceipt??null,collectionHealth:health,officialReceipt:l.officialDue?receipt:l.payload.officialReceipt??l.payload.receipt??null,marketReceipt:l.marketDue?{...market.receipt,asOf:now.toISOString()}:l.payload.marketReceipt??null,automation:{asOf:now.toISOString(),marketScheduled:activation.scheduledOptIn,marketCredential:activation.credential,bulkConfigured:bulkActivation.configured,bulkRequested:bulkActivation.requested,bulkRequestCap24h:4,marketRequestCap24h:24,officialCooldownHours:6,marketMinimumMinutes:30,scheduledChecksPerDay:3,scheduleTimesMYT:["09:47","16:47","23:47"],scheduleDays:"DAILY_INCLUDING_WEEKENDS",scope:"DAILY_WEEKLY_RESEARCH"}};
 const r=await publish(l,payload,now);
 console.log(JSON.stringify({status:r.status,revision:r.revision,coverage:health.status,receipt,market:market.receipt,bulkStatus}));
 }
 }else throw Error("Explicit collection approval required");
}catch{console.error("Private cache operation failed; no raw credentials or content logged.");process.exitCode=1;}
finally{await rm(dir,{recursive:true,force:true});}
