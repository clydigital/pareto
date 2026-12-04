import {collectionHealth} from "../research/collection-health.ts";
import {collectHostedMarket} from "./hosted-market-pilot.ts";
import {officialDashboard} from "../research/official-dashboard.ts";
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
const mode=process.env.PARETO_PERSIST_MODE??"check";
const dir=await mkdtemp(join(tmpdir(),"pareto-oidc-"));
try{
 if(mode==="check"){const r=await call("check");if(r.status!=="CONNECTED"||!Number.isSafeInteger(r.revision))throw Error("Check rejected");console.log(JSON.stringify({status:r.status,revision:r.revision,committedAt:r.committedAt}));}
 else if(mode==="collect"&&process.env.PARETO_OFFICIAL_APPROVED==="yes"){
 try{const creator=await call("creator_refresh");console.log(JSON.stringify({lane:"shared_creator_feed",status:creator.status,records:creator.records??null,reviewed:creator.reviewed??null}));}catch{console.log(JSON.stringify({lane:"shared_creator_feed",status:"UNAVAILABLE"}));}
 const l=await call("acquire");if(l.status==="DEFERRED")console.log("DEFERRED_COOLDOWN_OR_LEASE");
 else{
 if(!/^[0-9a-f-]{36}$/.test(l.lease??"")||!Number.isSafeInteger(l.revision)||!l.payload||typeof l.payload!=="object"||Array.isArray(l.payload))throw Error("Invalid lease");
 await writeFile(join(dir,"official-cache.json"),JSON.stringify(l.payload),{mode:0o600});
 const receipt=await officialRefresh(dir,process.env,fetch);const official=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
 let market;
 try{market=await collectHostedMarket(official,process.env,fetch);}catch{market={cache:official,receipt:{status:"FAILED",attempts:null,results:[]}};}
 const now=new Date(),health=collectionHealth(receipt,market.receipt,now);
 const payload={...market.cache,collectionHealth:health};
 const snapshot=officialDashboard(payload,now);
 const r=await call("commit_dashboard",{lease:l.lease,revision:l.revision,payload,snapshot});if(r.status!=="COMMITTED"||r.revision!==l.revision+1)throw Error("Commit rejected");
 console.log(JSON.stringify({status:r.status,revision:r.revision,coverage:health.status,receipt,market:market.receipt}));
 }
 }else throw Error("Explicit collection approval required");
}catch{console.error("Private cache operation failed; no raw credentials or content logged.");process.exitCode=1;}
finally{await rm(dir,{recursive:true,force:true});}
