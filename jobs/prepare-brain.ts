import {join} from "node:path";
import {writeFile,rename,unlink,open} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {vaultPath} from "../research/private-vault.ts";
import {loadInputs,loadObject} from "./unified-refresh.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {readModel} from "../web/read-model.ts";
import {preparePacket} from "../research/prepare-packet.ts";
import {planLane} from "../research/brain-policy.ts";
try{
 const lane=planLane(process.env.PARETO_BRAIN_LANE??"DOSSIER").lane;
 if(process.env.PARETO_BRAIN_PREPARE!=="yes")console.log(JSON.stringify({mode:"plan",lane,network:false,writes:false}));
 else{
 const market=await vaultPath(process.env.PARETO_MARKET_VAULT??""),research=await vaultPath(process.env.PARETO_RESEARCH_VAULT??""),now=new Date(),i=await loadInputs(market);
 const o=mergeOfficial(i.macro,i.calendar,await loadObject(market,"intelligence.json",2000000),await loadObject(market,"official-cache.json",3000000),now);
 const model=readModel(i.history,now,i.quotes,{},i.compass,i.fourhour,o.macro,o.calendar,{}, {},o.intelligence);
 const p=preparePacket(model,lane,now),tmp=join(research,".prepare-"+randomUUID()),lock=join(research,".prepare-lock"),h=await open(lock,"wx",0o600);
 try{await writeFile(tmp,JSON.stringify(p),{flag:"wx",mode:0o600});await rename(tmp,join(research,"brain-input.json"));}finally{await unlink(tmp).catch(()=>{});await h.close();await unlink(lock);}
 console.log(JSON.stringify({status:"PREPARED_LOCAL_ONLY",sourceCount:p.sources.length,gapCount:p.gaps.length,network:false}));
 }
}catch{console.error("Packet preparation failed; no input content logged.");process.exitCode=1;}
