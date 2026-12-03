import test from "node:test";
import assert from "node:assert/strict";
import {readBiases,parseAssessment} from "../contracts/market-bias.ts";
import {readModel} from "../web/read-model.ts";
const now=new Date("2026-12-03T08:00:00Z");
const valid={market:"XAUUSD",direction:"LEAN_BULLISH",confidence:"LOW",thesis:"Fixture only",asOf:"2026-12-03T06:00:00Z",reviewBy:"2026-12-04T06:00:00Z",horizon:"1–5 sessions",editionId:"test",countercase:"Fixture contrary case",reviewTrigger:"Fixture review",reasons:[{claim:"Fixture supporting evidence",source:"Example",url:"https://example.com/a",observedAt:"2026-12-03T05:00:00Z",effect:"SUPPORTS"},{claim:"Fixture contrary evidence",source:"Example",url:"https://example.com/b",observedAt:"2026-12-03T05:00:00Z",effect:"CHALLENGES"}]};
test("six fixed market slots, unknown is not neutral",()=>{const r=readModel({},now);assert.deepEqual(r.biases.map(x=>x.id),["XAUUSD","SPX","NDX","SEMIS","USDJPY","EURUSD"]);assert.ok(r.biases.every(x=>x.status==="UNAVAILABLE"&&x.assessment===null));});
test("dated assessment expires and rejects conflicting same-time judgments",()=>{assert.equal(readBiases({version:1,assessments:[valid]},now)[0].status,"CURRENT");assert.equal(readBiases({version:1,assessments:[valid]},new Date("2026-12-05"))[0].status,"EXPIRED");assert.equal(readBiases({version:1,assessments:[valid,{...valid,direction:"BEARISH"}]},now)[0].status,"UNAVAILABLE");});
test("rejects future evidence and missing countercase",()=>{assert.equal(parseAssessment({...valid,countercase:""},now),null);assert.equal(parseAssessment({...valid,reasons:[valid.reasons[0],{...valid.reasons[1],observedAt:"2026-12-05T05:00:00Z"}]},now),null);assert.equal(parseAssessment({...valid,asOf:"2026-12-05T06:00:00Z"},now),null);});

test("horizons stay independent and weights are explicit",()=>{
 const short={...valid,bullishWeight:60},medium={...valid,horizon:"2–6 weeks",direction:"BEARISH",bullishWeight:25},long={...valid,horizon:"3–6 months",direction:"NEUTRAL",bullishWeight:50};
 const b=readBiases({version:2,assessments:[short,medium,long]},now)[0];
 assert.deepEqual(b.horizons.map(h=>h.assessment?.bullishWeight),[60,25,50]);
 assert.equal(b.assessment?.direction,"LEAN_BULLISH");
 assert.equal(readBiases({version:2,assessments:[medium]},now)[0].status,"UNAVAILABLE");
 assert.equal(parseAssessment({...short,bullishWeight:101},now),null);
 assert.equal(parseAssessment({...short,bullishWeight:20},now),null);
 assert.equal(parseAssessment(valid,now)?.bullishWeight,null);
 assert.equal(readBiases({version:2,assessments:[short,{...medium,reviewBy:"2026-12-03T07:00:00Z"},long]},now)[0].horizons[1].status,"EXPIRED");
});
