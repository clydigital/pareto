import {resolve,join,isAbsolute} from "node:path";
import {open,writeFile,rename,unlink,lstat} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {readBounded,vaultPath} from "../research/private-vault.ts";
import {validatePacket,validateDraft,packetHash,packetAudit} from "../research/brain-contract.ts";
import {runBrain,buildPrompt} from "../research/brain-runner.ts";
import {LANES,planLane} from "../research/brain-policy.ts";
const mode=process.env.PARETO_BRAIN_MODE??"plan";
try{
 if(mode==="plan")console.log(JSON.stringify({mode,lanes:Object.keys(LANES),network:false,writes:false,policy:planLane(process.env.PARETO_BRAIN_LANE??"DOSSIER")}));
 else{
 const dir=await vaultPath(process.env.PARETO_RESEARCH_VAULT??""),input=process.env.PARETO_BRAIN_PACKET??join(dir,"brain-input.json");
 if(!isAbsolute(input))throw Error("Private absolute packet path required");const now=new Date(),p=validatePacket(await readBounded(input),now);
 if(mode==="audit")console.log(JSON.stringify({mode,packetHash:packetHash(p),sourceCount:p.sources.length,distinctOriginals:packetAudit(p).distinctOriginals,gapCount:p.gaps.length,network:false}));
 else if(mode==="draft"){
 if(process.env.PARETO_BRAIN_APPROVED!=="yes"||process.env.PARETO_BRAIN_MODEL_DATA_APPROVED!=="yes")throw Error("Explicit approval required");
 const lock=join(dir,".brain-lock"),h=await open(lock,"wx",0o600),tmp=join(dir,".brain-"+randomUUID());
 try{
 const target=join(dir,"brain-review.json"),priorPath=join(dir,"brain-attempt.json");
 let prior:any=null;try{prior=await readBounded(priorPath);}catch(e){if((e as NodeJS.ErrnoException).code!=="ENOENT")throw e;}
 const hash=packetHash(p);
 if(prior?.packetHash===hash||prior?.attemptedAt&&Date.parse(prior.attemptedAt)>+now-3600000){console.log(JSON.stringify({status:"DEFERRED_DUPLICATE_OR_COOLDOWN"}));}
 else{
 // Reserve before external inference. Failed requests do not get a retry loop.
 await writeFile(tmp,JSON.stringify({packetHash:hash,attemptedAt:now.toISOString()}),{flag:"wx",mode:0o600});await rename(tmp,priorPath);
 const r=await runBrain(p,process.env,fetch,now);
 if(r.draft){await writeFile(tmp,JSON.stringify({version:1,packet:p,draft:r.draft,...("specialist" in r&&r.specialist?{specialist:r.specialist}:{})}),{flag:"wx",mode:0o600});await rename(tmp,target);}
 console.log(JSON.stringify({status:r.status,packetHash:hash,attempts:r.attempts,retained:!!r.draft,...("specialist" in r&&r.specialist?{specialist:{classification:r.specialist.classification?.status??"DISABLED",challenge:r.specialist.challenge?.status??"DISABLED"}}:{})}));if(!r.draft)process.exitCode=1;
 }
 }finally{await unlink(tmp).catch(()=>{});await h.close();await unlink(lock);}
 }else throw Error("Unknown brain mode");
 }
}catch{console.error("Research brain operation rejected or unavailable. No private input or raw provider error logged.");process.exitCode=1;}
