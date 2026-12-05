import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {validateEdition,slots} from "../research/edition.ts";
import {publishEdition} from "../research/private-vault.ts";
import {readModel} from "../web/read-model.ts";
const now=new Date("2026-12-03T08:00:00Z"),asOf="2026-12-03T07:00:00.000Z",editionId="fixture";
const a={market:"XAUUSD",horizon:"1–5 sessions",direction:"LEAN_BULLISH",bullishWeight:60,confidence:"LOW",thesis:"Fixture",countercase:"Fixture contrary",reviewTrigger:"Fixture review",asOf,reviewBy:"2026-12-04T07:00:00.000Z",editionId,reasons:[{claim:"Fixture support",source:"Example A",url:"https://example.com/a",observedAt:asOf,effect:"SUPPORTS"},{claim:"Fixture challenge",source:"Example B",url:"https://example.com/b",observedAt:asOf,effect:"CHALLENGES"}]};
const draft={version:2,editionId,asOf,assessments:[a],unavailable:slots.slice(1).map(s=>{const [market,horizon]=s.split("|");return {market,horizon,reason:"Fixture missing evidence"};})};
test("every slot explicitly resolved, no fake weights",()=>{assert.equal(validateEdition(draft,now).unavailable.length,17);assert.throws(()=>validateEdition({...draft,unavailable:[]},now));assert.throws(()=>validateEdition({...draft,assessments:[{...a,bullishWeight:null}]},now));assert.throws(()=>validateEdition({...draft,assessments:[{...a,reasons:[a.reasons[0],{...a.reasons[1],url:a.reasons[0].url}]}]},now));const m=readModel({},now,{},draft);assert.equal(m.researchCoverage.current,1);assert.equal(m.biases[0].horizons[1].unavailableReason,"Fixture missing evidence");});
test("private publish is atomic, idempotent and immutable",async()=>{const d=await mkdtemp(join(tmpdir(),"pareto-research-"));try{const result=await publishEdition(draft,d,now);assert.equal(result.status,"PARTIAL");assert.equal((await publishEdition(draft,d,now)).hash,result.hash);const data=await readFile(join(d,"latest.json"),"utf8");assert.throws(()=>validateEdition({...draft,assessments:[{...a,reviewBy:"2026-12-03T07:30:00Z"}]},now));await assert.rejects(publishEdition({...draft,assessments:[{...a,thesis:"Conflicting"}]},d,now));assert.equal(await readFile(join(d,"latest.json"),"utf8"),data);}finally{await rm(d,{recursive:true,force:true});}});

import {hostedEdition} from "../web/hosted-edition.ts";
import {editionHash} from "../research/edition.ts";
test("hosted archive uses same edition validator and handles expiry without fabricating scores",()=>{
 const e=validateEdition(draft,now),row={edition_id:e.editionId,as_of:e.asOf,published_at:now.toISOString(),edition_hash:editionHash(e),edition:e};
 const p=hostedEdition([row],now);assert.equal(p?.researchCoverage.current,1);assert.equal(p?.biases[0].assessment?.bullishWeight,60);
 assert.equal(p?.biases[0].horizons[1].unavailableReason,"Fixture missing evidence");
 const expired=hostedEdition([row],new Date("2026-12-05T08:00:00Z"));assert.equal(expired?.researchCoverage.current,0);assert.equal(expired?.biases[0].status,"EXPIRED");
 assert.equal(hostedEdition([{...row,edition_id:"wrong"}],now),null);assert.equal(hostedEdition([{...row,edition:{...e,unavailable:[]}}],now),null);assert.equal(hostedEdition([],now),null);assert.equal(hostedEdition([row,row],now),null);
});
