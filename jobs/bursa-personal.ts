// Separate owner-personal data lane, using the existing reviewed GitHub OIDC identity.
import {probeEodhd} from "../runtime/eodhd-probe.ts";
import {bursaPersonalHistory} from "../collectors/eodhd-bursa-personal.ts";
import {AUDIENCE} from "../storage/oidc-auth.ts";
import {resolve} from "node:path";
import {pathToFileURL} from "node:url";
type Call=(op:string,args?:Record<string,unknown>)=>Promise<any>;
export async function runBursaPersonal(env:NodeJS.ProcessEnv,transport:typeof fetch,call:Call,now=new Date()){
 if(env.PARETO_EODHD_PERSONAL_APPROVED!=="yes")return {status:"NOT_APPROVED"};
 if(!env.EODHD_API_KEY?.trim())return {status:"NO_CREDENTIAL"};
 const local=new Date(+now+8*3600000);
 // The previous weekday is the new data opportunity on Tue-Sat MYT.
 // Manual approval can diagnose independently; the DB lease still gates it.
 if(env.GITHUB_EVENT_NAME==="schedule"&&[0,1].includes(local.getUTCDay()))return {status:"NO_NEW_WEEKDAY"};
 const l=await call("bursa_reserve");
 if(l?.status!=="RESERVED")return {status:["ALREADY_ATTEMPTED","OWNER_UNVERIFIED"].includes(l?.status)?l.status:"LEASE_UNAVAILABLE"};
 if(typeof l.lease!=="string"||!/^[0-9a-f-]{36}$/.test(l.lease))return {status:"LEASE_UNAVAILABLE"};
 const rows:NonNullable<ReturnType<typeof bursaPersonalHistory>>[]=[];
 const checks=await probeEodhd({...env,PARETO_PILOT_APPROVED:"yes",PARETO_EODHD_TECHNICAL_PROBE:"no"},transport,now,(symbol,raw)=>{
  const x=bursaPersonalHistory(symbol,raw,now);
  if(x&&x.ageDays<=6)rows.push(x);
 });
 const committed=await call("bursa_commit",{lease:l.lease,rows});
 if(!["STORED","PARTIAL","NO_DATA"].includes(committed?.status)||!Number.isSafeInteger(committed.rows)||committed.rows<0||committed.rows>rows.length)return {status:"COMMIT_UNVERIFIED",checks};
 const readback=await call("bursa_check");
 if(readback?.status!==committed.status||readback.rows!==committed.rows||!Number.isSafeInteger(readback.stored)||readback.stored<committed.rows||readback.stored>3)return {status:"READBACK_UNVERIFIED",checks};
 return {status:committed.status,rows:committed.rows,stored:readback.stored,checks,readback:"VERIFIED"};
}
async function oidcCall(op:string,args:Record<string,unknown>={}){
 const request=process.env.ACTIONS_ID_TOKEN_REQUEST_URL,secret=process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(!request||!secret)throw Error("Identity unavailable");
 const u=new URL(request);if(u.protocol!=="https:")throw Error("Invalid identity URL");u.searchParams.set("audience",AUDIENCE);
 const r=await fetch(u,{headers:{Authorization:"Bearer "+secret},redirect:"error",signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Identity unavailable");
 const token=(await r.json()).value;if(typeof token!=="string"||token.length>16000)throw Error("Invalid identity");
 const p=await fetch("https://qdtlrfgxpsnxajiptrno.supabase.co/functions/v1/pareto-official-cache",{method:"POST",headers:{Authorization:"Bearer "+token,"content-type":"application/json"},body:JSON.stringify({op,...args}),redirect:"error",signal:AbortSignal.timeout(25000)});
 if(!p.ok)throw Error("Personal storage unavailable");return p.json();
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 try{const result=await runBursaPersonal(process.env,fetch,oidcCall);console.log("PARETO_BURSA_PERSONAL "+JSON.stringify(result));if(/UNVERIFIED|UNAVAILABLE/.test(result.status))process.exitCode=1;}
 catch{console.error("PARETO_BURSA_PERSONAL unavailable; no raw response or credential logged");process.exitCode=1;}
}
