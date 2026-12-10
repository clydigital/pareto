// Manual local-only runner. No external network, upload, schedule or portfolio mutation.
import {readFileSync} from "node:fs";
import {monthlyDcaStudy,type MonthlyPoint} from "../core/monthly-dca-study.ts";
const file=process.argv[2],asOf=process.argv[3];
if(!file||!asOf||!/^\d{4}-\d{2}-\d{2}$/.test(asOf)||!Number.isFinite(Date.parse(asOf))||new Date(asOf).toISOString().slice(0,10)!==asOf||Date.parse(asOf)>Date.now())throw Error("Usage: node --experimental-strip-types jobs/monthly-dca-review.ts <authorized-local-input.json> <as-of-YYYY-MM-DD>");
const raw=readFileSync(file,"utf8");if(Buffer.byteLength(raw)>2000000)throw Error("INPUT_TOO_LARGE");
const input=JSON.parse(raw),cutoff=asOf.slice(0,7);
const prior=(x:unknown):MonthlyPoint[]=>{if(!Array.isArray(x)||x.length>2500||x.some(p=>!p||typeof p.month!=="string"||typeof p.value!=="number"))throw Error("INVALID_INPUT");return x.filter(p=>p.month<cutoff);};
if(typeof input.instrument!=="string"||typeof input.priceBasis!=="string"||typeof input.source!=="string"||input.instrument.length>100||input.source.length>500||input.priceBasis.length>150)throw Error("INPUT_PROVENANCE_REQUIRED");
console.log(JSON.stringify({scope:"OWNER_PRIVATE_MANUAL_RESEARCH",instrument:input.instrument,priceBasis:input.priceBasis,source:input.source,cutoff,asOf,qualification:"UNVALIDATED",...monthlyDcaStudy(prior(input.asset),prior(input.cpi),prior(input.yields),input.benchmark?prior(input.benchmark):[],true)},null,2));
