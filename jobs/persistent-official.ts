import {mkdtemp,writeFile,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {officialRefresh} from "./official-refresh.ts";
import {databaseEnv,acquire,commitCache,readCache} from "../storage/official-db.ts";
const mode=process.env.PARETO_PERSIST_MODE??"check";
if(!["check","collect"].includes(mode))throw Error("Invalid persistence mode");
const dir=await mkdtemp(join(tmpdir(),"pareto-private-"));
try{
 const pem=process.env.PARETO_DB_CA_PEM??"";
 if(!pem.startsWith("-----BEGIN CERTIFICATE-----")||pem.length>50000)throw Error("Database CA certificate required");
 const ca=join(dir,"db-ca.pem");await writeFile(ca,pem,{mode:0o600});
 const env=databaseEnv({...process.env,PARETO_DB_CA_FILE:ca});
 if(mode==="check"){const r=readCache(env);console.log(JSON.stringify({status:"CONNECTED",revision:r.revision,committedAt:r.committedAt}));}
 else{
 if(process.env.PARETO_OFFICIAL_APPROVED!=="yes")throw Error("Collection approval required");
 const lease=acquire(env);
 if(!lease)console.log(JSON.stringify({status:"DEFERRED_COOLDOWN_OR_LEASE"}));
 else{
 await writeFile(join(dir,"official-cache.json"),JSON.stringify(lease.payload),{mode:0o600});
 // Do not send private data, portfolio, or DB credentials to research models.
 const receipt=await officialRefresh(dir,process.env,fetch);
 const record=JSON.parse(await readFile(join(dir,"official-cache.json"),"utf8"));
 const revision=commitCache(env,lease,record);
 console.log(JSON.stringify({status:"COMMITTED",revision,receipt}));
 }
 }
}catch{console.error("Private persistence check or collection unavailable; no raw error or data logged.");process.exitCode=1;}
finally{await rm(dir,{recursive:true,force:true});}
