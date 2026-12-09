import test from "node:test";import assert from "node:assert/strict";
import {classifyEvidence,challengeDraft} from "../research/ai-specialists.ts";
import type {Packet} from "../research/brain-contract.ts";
const asOf="2026-12-09T00:00:00.000Z";
const p:Packet={version:1,id:"fixture",asOf,lane:"MACRO",previousEditionId:null,sources:[{id:"s",originalId:"original",class:"PRIMARY",publisher:"Fixture",url:"https://example.com",observedAt:asOf,retrievedAt:asOf,summary:"A synthetic policy announcement",primaryRegion:"US",affectedRegions:[],rights:"MODEL_ALLOWED"}],measurements:[],gaps:[],theses:[]};
const env={PARETO_BRAIN_APPROVED:"yes",PARETO_BRAIN_MODEL_DATA_APPROVED:"yes",PARETO_BRAIN_EXTRA_PROVIDERS_APPROVED:"yes",PARETO_BRAIN_SPECIALISTS:"yes",GROQ_API_KEY:"fixture",OPENROUTER_API_KEY:"fixture"};
const fixture=(rows:any[])=>(async()=>new Response(JSON.stringify({choices:[{finish_reason:"stop",message:{content:JSON.stringify({rows})}}]}))) as typeof fetch;
test("Groq extracts only exact source-grounded classification; unknown IDs or invented excerpts rejected",async()=>{
 const good={sourceId:"s",category:"POLICY",excerpt:"policy announcement"};assert.equal((await classifyEvidence(p,{env,transport:fixture([good])})).status,"REVIEW_REQUIRED");
 for(const bad of [{...good,sourceId:"fake"},{...good,excerpt:"invented"}])assert.equal((await classifyEvidence(p,{env,transport:fixture([bad])})).status,"INVALID_SPECIALIST_OUTPUT");
 await assert.rejects(classifyEvidence(p,{env:{},transport:fixture([good])}));await assert.rejects(classifyEvidence({...p,sources:[{...p.sources[0],rights:"LOCAL_ONLY"}]},{env,transport:fixture([good])}));
});
test("OpenRouter critique stays source-linked or explicit evidence gap",async()=>{
 const d={sections:{regime:{text:"Synthetic claim"}}},good={kind:"COUNTERCASE",section:"regime",sourceIds:["s"],note:"Alternative interpretation",nextTest:"Check original"};
 assert.equal((await challengeDraft(p,d,{env,transport:fixture([good])})).status,"REVIEW_REQUIRED");
 assert.equal((await challengeDraft(p,d,{env,transport:fixture([{...good,sourceIds:["fake"]}])})).status,"INVALID_SPECIALIST_OUTPUT");
 assert.equal((await challengeDraft(p,d,{env,transport:fixture([{...good,sourceIds:[]}])})).status,"INVALID_SPECIALIST_OUTPUT");
 assert.equal((await challengeDraft(p,d,{env,transport:fixture([{...good,kind:"MISSING_EVIDENCE",sourceIds:[]}])})).status,"REVIEW_REQUIRED");
});
