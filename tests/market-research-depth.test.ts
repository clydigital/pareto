import test from "node:test";import assert from "node:assert/strict";
import {parseMyCycle,fetchMyCycle} from "../collectors/malaysia-cycle.ts";
import {FRED_SERIES,fetchFred} from "../collectors/official-sources.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {macroConditions} from "../core/macro-conditions.ts";
import {SEC_FACT_ISSUERS} from "../collectors/sec-companyfacts.ts";
import {readFundamentals} from "../core/fundamentals-intelligence.ts";
import {indexResearchRead} from "../research/index-research.ts";
const now=new Date("2026-12-07T09:00:00Z");
test("DOSM cycle exact periods, no mixed adjusted basis, no fabricated comparator",async()=>{
 const mei="date,leading,coincident,lagging,leading_diffusion,coincident_diffusion\n2025-09-01,100,100,100,45,50\n2026-09-01,102,106,101,55,65";
 const ipi="series,date,index,index_sa\nabs,2026-09-01,105,110\ngrowth_yoy,2026-09-01,6.3,5.2\ngrowth_mom,2026-09-01,1.2,0.8";
 const m=parseMyCycle("mei",mei,now),i=parseMyCycle("ipi",ipi,now);
 assert.equal(m.find(r=>r.id==="MY_LEADING_YOY")?.value,2);
 assert.equal(m.find(r=>r.id==="MY_COINCIDENT_YOY")?.value,6);
 assert.equal(i.find(r=>r.id==="MY_IPI_YOY")?.value,6.3);
 assert.equal(i.find(r=>r.id==="MY_IPI_MOM_SA")?.value,0.8);
 assert.throws(()=>parseMyCycle("mei",mei+"\n2026-09-01,100,100,100,50,50",now));
 const transport=(async(u:URL)=>{assert.equal(u.href,"https://storage.dosm.gov.my/mei/mei.csv");return new Response(mei);}) as typeof fetch;
 assert.equal((await fetchMyCycle("mei",transport,now)).length,m.length);
 const merged=mergeOfficial({}, {}, {},{version:1,entries:{"my-cycle-mei":{checkedAt:now.toISOString(),value:m},"my-cycle-ipi":{checkedAt:now.toISOString(),value:i}}},now);
 const model=macroConditions(merged.macro,now);assert.equal(model.metrics.find(r=>r.id==="MY_IPI_YOY")?.value,6.3);
});
test("US extended official series preserve original transformations and source dates",async()=>{
 const spec=FRED_SERIES.find(s=>s[0]==="INDPRO")!;
 const transport=(async(u:URL)=>{assert.equal(u.searchParams.get("series_id"),"INDPRO");assert.equal(u.searchParams.get("units"),"pc1");return new Response(JSON.stringify({units:"pc1",observations:[{date:"2026-10-01",value:"2.5"}]}));}) as typeof fetch;
 const value=await fetchFred(spec,"fixture",transport,now);
 const merged=mergeOfficial({}, {}, {},{version:1,entries:{INDPRO:{checkedAt:now.toISOString(),value}}},now);
 assert.equal(macroConditions(merged.macro,now).metrics.find(r=>r.id==="US_IPI_YOY")?.value,2.5);
});
test("expanded issuers remain distinct and admitted by existing reader",()=>{
 assert.equal(Object.keys(SEC_FACT_ISSUERS).length,21);
 for(const [symbol,[,name,theme]] of Object.entries(SEC_FACT_ISSUERS)){
  assert.equal(readFundamentals({version:1,companies:[{id:"US:"+symbol,name,theme,currency:"USD",metrics:[]}]},now).companies.length,1);
 }
});
test("index source registry uses same-session ETF proxy only, no fabricated index levels or weights",()=>{
 const row={symbol:"SPY",status:"INDICATIVE",session:"2026-12-04",sourceUrl:"https://example.com",returns:{"1":1,"3":2,"5":null}};
 const r=indexResearchRead([row],"2026-12-04");assert.equal(r.coverage.available,1);assert.equal(r.items[0].priceBasis,"ETF_PROXY_ONLY");assert.deepEqual(r.items[0].returnWindows,[1,3]);assert.equal(r.items[0].weights,"NOT_ACQUIRED");
 assert.equal(indexResearchRead([row],"2026-12-07").coverage.available,0);assert.equal(indexResearchRead([row,row],"2026-12-04").coverage.available,0);
});
