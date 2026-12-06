import {join,isAbsolute} from "node:path";import {readBounded,vaultPath} from "../research/private-vault.ts";import {selectAttention} from "../research/attention.ts";
try{
 if(process.env.PARETO_ATTENTION_RUN!=="yes")console.log(JSON.stringify({mode:"plan",network:false,writes:false,policy:"pareto-ljf-attention/1"}));
 else{
 const vault=await vaultPath(process.env.PARETO_RESEARCH_VAULT??"");
 const input=join(vault,"attention-input.json");if(!isAbsolute(input))throw Error("Invalid vault");
 const rows=await readBounded(input);const packet=selectAttention(rows,new Date(),4);
 // Emit only a receipt, not source text or personal records, in shared logs.
 console.log(JSON.stringify({status:packet.status,asOf:packet.asOf,selected:packet.selected.map(x=>({id:x.lead.id,eventKey:x.lead.eventKey,reservation:x.reservation})),eligible:packet.eligibleClusters,watchOnly:packet.watchOnlyClusters,rejected:packet.rejected,conflicted:packet.conflicted,network:false,writes:false}));
 }
}catch{console.error("Attention input rejected; no source content logged.");process.exitCode=1;}
