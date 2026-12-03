import {pathToFileURL} from "node:url";
import {resolve,relative,isAbsolute} from "node:path";
import {lstat,realpath} from "node:fs/promises";
import {credentialStatus} from "./credentials.ts";
export async function preflight(env:NodeJS.ProcessEnv=process.env){
 const node=process.versions.node.split(".").map(Number),nodeReady=node[0]>22||node[0]===22&&node[1]>=13;
 const root=await realpath(process.cwd());
 const checks=await Promise.all(["PARETO_MARKET_VAULT","PARETO_RESEARCH_VAULT"].map(async name=>{
 const input=env[name];
 if(!input||!isAbsolute(input))return {name,status:"MISSING_OR_RELATIVE"};
 try{const s=await lstat(input);if(!s.isDirectory()||s.isSymbolicLink())return {name,status:"INVALID_DIRECTORY"};
 const actual=await realpath(input),rel=relative(root,actual);
 if(rel===""||(!rel.startsWith(".."+"/")&&!rel.startsWith(".."+"\\")&&rel!==".."&&!isAbsolute(rel)))return {name,status:"INSIDE_REPOSITORY"};
 return {name,status:"READY"};
 }catch{return {name,status:"MISSING_OR_UNREADABLE"};}
 }));
 const credentials=credentialStatus(env);
 const port=Number(env.PARETO_PORT??4173),portReady=Number.isInteger(port)&&port>=1024&&port<=65535;
 const localReady=nodeReady&&portReady&&checks.every(c=>c.status==="READY");
 return {nodeReady,portReady,privateVaults:checks,credentials,localReady,collectionConfigured:localReady&&credentials.twelveData!=="CONFLICT"&&(credentials.twelveData==="PRESENT"||credentials.fmp==="PRESENT"),sharedQuotaConfirmed:env.PARETO_SHARED_QUOTA_CONFIRMED==="yes",networkVerified:false,networkCalls:0};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const r=await preflight();console.log(JSON.stringify(r,null,2));if(!r.localReady)process.exitCode=1;}
