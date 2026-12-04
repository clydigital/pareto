import {join,isAbsolute} from "node:path";import {writeFile,open,unlink} from "node:fs/promises";
import {readBounded,vaultPath} from "../research/private-vault.ts";
import {routeLane,WORKFLOW_MAP} from "../research/brain-policy.ts";
import {preparePacket,buildDraftPrompt,validateDraft} from "../research/evidence-packet.ts";
import {generateGemini} from "../research/gemini-router.ts";
const mode=process.argv[2]??"plan";
try{
 if(mode==="plan"){console.log(JSON.stringify({mode,lanes:WORKFLOW_MAP.map(x=>({...x,route:routeLane(x.lane)})),network:false,writes:false}));}
 else if(mode==="prepare"||mode==="draft"){
 const path=process.env.PARETO_BRAIN_INPUT??"";if(!isAbsolute(path))throw Error("Absolute private intake required");
 const dir=await vaultPath(process.env.PARETO_RESEARCH_VAULT??""),p=await preparePacket(await readBounded(path),new Date());
 const lock=join(dir,".brain-lock"),h=await open(lock,"wx",0o600);
 try{
 if(mode==="prepare"){await writeFile(join(dir,"packet-"+p.packetHash+".json"),JSON.stringify(p),{mode:0o600,flag:"wx"});console.log(JSON.stringify({status:"PREPARED",packetHash:p.packetHash,claims:p.claims.length,network:false}));}
 else{
 if(process.env.PARETO_BRAIN_MODEL_APPROVED!=="yes"||process.env.PARETO_SHARED_QUOTA_CONFIRMED!=="yes")throw Error("Explicit model use and shared quota approval required");
 const prompt=buildDraftPrompt(p);
 // Claim the packet hash before provider IO; no repeat billing from accidental retries.
 const attempt=join(dir,"brain-attempt-"+p.packetHash+".json");
 await writeFile(attempt,JSON.stringify({at:new Date().toISOString(),status:"ATTEMPT_RESERVED"}),{mode:0o600,flag:"wx"});
 const g=await generateGemini(prompt,{transport:fetch,maxOutputTokens:2048});
 if(g.status!=="ACCEPTED")throw Error("Model unavailable");
 const draft=validateDraft(JSON.parse(g.text!),p);
 await writeFile(join(dir,"brain-draft-"+p.packetHash+".json"),JSON.stringify({...draft,model:g.model,route:g.route}),{mode:0o600,flag:"wx"});
 console.log(JSON.stringify({status:draft.status,packetHash:p.packetHash,route:g.route,attempts:g.attempts}));
 }
 }finally{await h.close();await unlink(lock);}
 }else throw Error("Unsupported mode");
}catch{console.error("Research Brain unavailable or input rejected. No private content or raw provider errors logged.");process.exitCode=1;}
