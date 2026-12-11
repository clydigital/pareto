import test from "node:test";
import assert from "node:assert/strict";
import {probeEodhd,remainingDaily,inspectBursaHistory} from "../runtime/eodhd-probe.ts";
const now=new Date("2026-12-12T01:00:00Z"),env={EODHD_API_KEY:"fixture-secret",PARETO_PILOT_APPROVED:"yes"};
const quota={apiRequests:4,apiRequestsDate:"2026-12-12",dailyRateLimit:20,extraLimit:500};
const rows=Array.from({length:170},(_,i)=>({date:new Date(Date.parse("2026-01-01")+i*86400000).toISOString().slice(0,10),open:10,high:11,low:9,close:10.5,adjusted_close:10,volume:1000}));
test("EODHD quota uses UTC accounting and never counts bonus credits",()=>{
 assert.equal(remainingDaily(quota,now),16);
 assert.equal(remainingDaily({...quota,apiRequestsDate:"2026-12-11"},now),20);
 assert.equal(remainingDaily({...quota,dailyRateLimit:100000},now),16);
 assert.equal(remainingDaily({...quota,apiRequestsDate:"2026-12-13"},now),null);
 assert.equal(remainingDaily({...quota,apiRequestsDate:null},now),16);
 assert.equal(remainingDaily({...quota,apiRequestsDate:"",apiRequests:18},now),2);
 assert.equal(remainingDaily({...quota,apiRequests:undefined,apiRequestsDate:null},now),null);
});
test("EODHD history validation excludes duplicate dates, invalid OHLC and missing adjustments",()=>{
 assert.equal(inspectBursaHistory(rows,"2025-12-12","2026-12-11"),"HISTORY_DEPTH_D20_D50_CANDIDATE");
 assert.equal(inspectBursaHistory([...rows,rows[0]],"2025-12-12","2026-12-11"),"INVALID_RESPONSE");
 assert.equal(inspectBursaHistory([{...rows[0],adjusted_close:null}],"2025-12-12","2026-12-11"),"INVALID_RESPONSE");
 assert.equal(inspectBursaHistory([{...rows[0],high:1}],"2025-12-12","2026-12-11"),"INVALID_RESPONSE");
});
test("probe uses only account plus three exact EOD endpoints, reports statuses only and stops on denial",async()=>{
 const paths:string[]=[];
 const transport=(async(input:URL|string)=>{const u=new URL(String(input));paths.push(u.pathname);assert.equal(u.searchParams.get("api_token"),"fixture-secret");return Response.json(u.pathname.endsWith("/user")?{...quota,email:"private@example.invalid"}:rows);}) as typeof fetch;
 const r=await probeEodhd(env,transport,now);
 assert.deepEqual(paths,["/api/user","/api/eod/5347.KLSE","/api/eod/6742.KLSE","/api/eod/5141.KLSE"]);
 assert.equal(r.length,4);assert.ok(!JSON.stringify(r).includes("private@example"));assert.ok(!JSON.stringify(r).includes("fixture-secret"));assert.ok(!JSON.stringify(r).includes("adjusted_close"));
 paths.length=0;const denied=(async(input:URL|string)=>{const u=new URL(String(input));paths.push(u.pathname);return u.pathname.endsWith("/user")?Response.json(quota):new Response("",{status:403});}) as typeof fetch;
 const d=await probeEodhd(env,denied,now);assert.equal(paths.length,2);assert.equal(d[1].status,"ENTITLEMENT_DENIED");
 paths.length=0;await probeEodhd({...env,PARETO_PILOT_APPROVED:"no"},transport,now);assert.equal(paths.length,0);
});
