import {BIAS_MARKETS,HORIZONS,parseAssessment,type Assessment} from "../contracts/market-bias.ts";
import {createHash} from "node:crypto";
export const slots=BIAS_MARKETS.flatMap(m=>HORIZONS.map(h=>m.id+"|"+h.legacy));
export type Edition={version:2;editionId:string;asOf:string;assessments:Assessment[];unavailable:{market:string;horizon:string;reason:string}[]};
const obj=(x:unknown)=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
export function validateEdition(input:unknown,now:Date):Edition{
 const r=obj(input);
 if(r.version!==2||typeof r.editionId!=="string"||r.editionId.toLowerCase()==="latest"||!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(r.editionId)||typeof r.asOf!=="string"||!Number.isFinite(Date.parse(r.asOf))||new Date(r.asOf).toISOString()!==r.asOf||Date.parse(r.asOf)>+now||!Array.isArray(r.assessments)||!Array.isArray(r.unavailable)||r.assessments.length+r.unavailable.length!==slots.length)throw Error("Invalid edition envelope");
 const seen=new Set<string>(),assessments:Assessment[]=[],unavailable:Edition["unavailable"]=[];
 function admit(m:string,h:string){const k=m+"|"+h;if(!slots.includes(k)||seen.has(k))throw Error("Invalid or duplicate research slot");seen.add(k);}
 for(const raw of r.assessments){
  const a=parseAssessment(raw,now);
  if(!a||a.editionId!==r.editionId||a.asOf!==r.asOf||a.bullishWeight===null||Date.parse(a.reviewBy)<=+now||!a.reasons.some(e=>e.effect==="CHALLENGES"))throw Error("Invalid, expired or incomplete assessment");
  if(new Set(a.reasons.map(e=>e.url)).size<2)throw Error("Require two distinct evidence URLs");
  admit(a.market,a.horizon);assessments.push(a);
 }
 for(const raw of r.unavailable){const a=obj(raw);if(typeof a.market!=="string"||typeof a.horizon!=="string"||typeof a.reason!=="string"||!a.reason.trim()||a.reason.length>300)throw Error("Invalid unavailable reason");admit(a.market,a.horizon);unavailable.push({market:a.market,horizon:a.horizon,reason:a.reason});}
 if(seen.size!==slots.length)throw Error("Incomplete edition");
 return {version:2,editionId:r.editionId,asOf:r.asOf,assessments:assessments.sort((a,b)=>slots.indexOf(a.market+"|"+a.horizon)-slots.indexOf(b.market+"|"+b.horizon)),unavailable:unavailable.sort((a,b)=>slots.indexOf(a.market+"|"+a.horizon)-slots.indexOf(b.market+"|"+b.horizon))};
}
export function editionHash(e:Edition){return createHash("sha256").update(JSON.stringify(e)).digest("hex");}
