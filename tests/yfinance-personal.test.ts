import test from "node:test";
import assert from "node:assert/strict";
import {parseYfinancePersonal,comparePrivateHistory,privateYfinanceReview,optionalPrimaryHistory} from "../collectors/yfinance-personal.ts";
import {quantSession} from "../core/quant-readiness.ts";
const now=new Date("2026-12-09T15:00:00Z"),expected="2026-12-08";
function fixture(){
 const bars=[];
 for(let t=Date.parse("2026-08-01");t<=Date.parse(expected);t+=86400000){
  const date=new Date(t).toISOString().slice(0,10);if(!quantSession(date))continue;
  const close=100+bars.length*.1+Math.sin(bars.length)*2;
  bars.push({date,open:close,high:close+1,low:close-1,close,volume:1000});
 }
 return {symbol:"SPY",source:"yahoo-secondary-yfinance",basis:"provider_close_unverified",adjustment:"auto_adjust_false_provider_basis_unverified",quantEligible:false,retrievedAt:now.toISOString(),asOf:expected,bars};
}
test("private review uses existing EMA and momentum kernels, never qualifies production",()=>{
 const r=privateYfinanceReview("SPY",fixture(),null,now);
 assert.equal(r.status,"CURRENT");assert.equal(r.analysis.status,"INDICATIVE");
 assert.ok(r.analysis.scan?.observations.some(o=>o.frame==="D"&&o.period===20));
 assert.equal(r.productionEligible,false);assert.equal(r.quantEligible,false);assert.equal(r.parity,null);
});
test("identity, invalid sessions, future retrieval and gaps fail closed",()=>{
 const r=fixture();
 assert.throws(()=>parseYfinancePersonal("QQQ",r,now));
 assert.throws(()=>parseYfinancePersonal("SPY",{...r,retrievedAt:"2026-12-10T00:00:00Z"},now));
 assert.throws(()=>parseYfinancePersonal("SPY",{...r,bars:[...r.bars,r.bars.at(-1)]},now));
 assert.equal(parseYfinancePersonal("SPY",{...r,bars:r.bars.filter((_,i)=>i!==r.bars.length-2)},now).status,"GAPPED");
});
test("parity diagnostic flags scale mismatch and does not certify adjustment",()=>{
 const a=parseYfinancePersonal("SPY",fixture(),now);
 assert.equal(comparePrivateHistory(a,a).status,"WITHIN_SCREENING_TOLERANCE");
 const b={...a,bars:a.bars.map(x=>({...x,close:x.close*2}))};
 assert.equal(comparePrivateHistory(a,b).status,"DIFFERENCE_DETECTED");
 assert.equal(comparePrivateHistory(a,{...a,bars:a.bars.slice(-2)}).status,"UNAVAILABLE");
});

test("parity accepts shorter contiguous suffix and stops at gaps",()=>{
 const a=parseYfinancePersonal("SPY",fixture(),now);
 const short={...a,bars:a.bars.slice(-30)};
 assert.equal(comparePrivateHistory(a,short).overlap,30);
 assert.equal(comparePrivateHistory(a,short).status,"WITHIN_SCREENING_TOLERANCE");
 const gapped={...a,bars:a.bars.filter((_,i)=>i!==a.bars.length-26)};
 assert.equal(comparePrivateHistory(a,gapped).overlap,25);
});
test("invalid optional primary file does not suppress secondary research",()=>{
 for(const value of [null,[],false,"bad",0])assert.deepEqual(optionalPrimaryHistory(value),{});
 assert.deepEqual(optionalPrimaryHistory({SPY:1}),{SPY:1});
});
