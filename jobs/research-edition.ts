import {isAbsolute} from "node:path";
import {readBounded,publishEdition} from "../research/private-vault.ts";
import {validateEdition,editionHash,slots} from "../research/edition.ts";
const mode=process.argv[2]??"plan";
if(mode==="plan"){console.log(JSON.stringify({mode,requiredSlots:slots,network:false,writes:false},null,2));}
else if(mode==="validate"||mode==="publish"||mode==="hosted-sql"){
 const source=process.env.PARETO_RESEARCH_DRAFT??"";
 if(!isAbsolute(source))throw Error("Absolute private research draft path required");
 const input=await readBounded(source),now=new Date();
 if(mode==="validate"){const e=validateEdition(input,now);console.log(JSON.stringify({status:"VALID",editionId:e.editionId,hash:editionHash(e),assessed:e.assessments.length,unavailable:e.unavailable.length}));}
 else if(mode==="hosted-sql"){
  if(process.env.PARETO_RESEARCH_PUBLISH_APPROVED!=="yes")throw Error("Explicit publishing approval required");
  const e=validateEdition(input,now),literal=(s:string)=>"\u0027"+s.replaceAll("\u0027","\u0027\u0027")+"\u0027";
  // Local operator only. Pipe to a protected file, not CI logs; no network or DB credentials here.
  console.log("select public.pareto_publish_research_edition("+literal(JSON.stringify(e))+"::jsonb,"+literal(editionHash(e))+");");
 }
 else{
  if(process.env.PARETO_RESEARCH_PUBLISH_APPROVED!=="yes")throw Error("Explicit publishing approval required");
  console.log(JSON.stringify(await publishEdition(input,process.env.PARETO_RESEARCH_VAULT??"",now)));
 }
}else throw Error("Expected plan, validate, publish or hosted-sql");
