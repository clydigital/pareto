import test from "node:test";import assert from "node:assert/strict";
import {parseSecCompanyFacts} from "../collectors/sec-companyfacts.ts";
import {parseBlsDirect} from "../collectors/bls-direct.ts";
import {readFundamentals} from "../core/fundamentals-intelligence.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
const now=new Date("2026-12-06T00:00:00Z"),accn="0001045810-26-000123",base={start:"2026-08-01",end:"2026-10-31",filed:"2026-11-20",form:"10-Q",accn};
const field=(...rows:any[])=>({units:{USD:rows}});
test("SEC facts keep discrete quarter and exact filing, derive margins and only matched debt",()=>{
 const instant={end:base.end,filed:base.filed,form:base.form,accn};
 const p={cik:1045810,facts:{"us-gaap":{
 RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:1000},{...base,start:"2025-08-01",end:"2025-10-31",val:800},{...base,start:"2026-02-01",val:2700}),
 GrossProfit:field({...base,val:700}),OperatingIncomeLoss:field({...base,val:600}),NetIncomeLoss:field({...base,val:500}),
 NetCashProvidedByUsedInOperatingActivities:field({...base,val:550}),PaymentsToAcquirePropertyPlantAndEquipment:field({...base,start:"2026-02-01",val:100}),
 CashAndCashEquivalentsAtCarryingValue:field({...instant,val:1200}),
 LongTermDebtCurrent:field({...instant,val:100}),LongTermDebtNoncurrent:field({...instant,val:900})
 }}};
 const c=parseSecCompanyFacts("NVDA",p,now),m=(id:string)=>c.metrics.find(x=>x.id===id);
 assert.equal(m("REVENUE")?.value,1000);assert.equal(m("GROSS_MARGIN")?.value,70);assert.equal(m("OPERATING_MARGIN")?.value,60);
 assert.equal(m("REVENUE_GROWTH")?.value,25);assert.equal(m("FCF"),undefined);assert.equal(m("LONG_TERM_DEBT")?.value,1000);
 assert.equal(m("REVENUE")?.publishedAt,"2026-11-21T05:00:00.000Z");
 const cache={version:1,entries:{"sec-facts-NVDA":cacheEntry(c,now)}};
 assert.equal(readFundamentals(mergeOfficial({},{},{},cache,now).fundamentals,now).coverage.withMetrics,1);
 assert.throws(()=>parseSecCompanyFacts("AMD",p,now));
});
test("BLS exact monthly comparator does not bridge shutdown hole",()=>{
 const p={status:"REQUEST_SUCCEEDED",Results:{series:[{seriesID:"CUSR0000SA0",data:[{year:"2026",period:"M10",value:"337.476"},{year:"2026",period:"M09",value:"336.298"},{year:"2025",period:"M10",value:"-"},{year:"2025",period:"M09",value:"324.245"}]}]}};
 const rows=parseBlsDirect("CUSR0000SA0",p,now);
 assert.equal(rows.find(r=>r.id==="US_CPI_MOM"&&r.date==="2026-10-01")?.value,0.3503);
 assert.equal(rows.find(r=>r.id==="US_CPI_YOY"&&r.date==="2026-10-01"),undefined);
 assert.throws(()=>parseBlsDirect("LNS14000000",p,now));
 const o=mergeOfficial({},{},{},{version:1,entries:{"bls-direct-CUSR0000SA0":cacheEntry(rows,now)}},now);
 assert.ok(o.macro.observations.some(r=>r.id==="US_CPI_MOM"&&r.date==="2026-10-01"));
});

test("capital efficiency pressure distinguishes positive FCF from negative growth",()=>{const prev={...base,start:"2025-08-01",end:"2025-10-31"},p={cik:1045810,facts:{"us-gaap":{RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:1280},{...prev,val:1000}),GrossProfit:field({...base,val:921.6},{...prev,val:750}),NetCashProvidedByUsedInOperatingActivities:field({...base,val:400},{...prev,val:350}),PaymentsToAcquirePropertyPlantAndEquipment:field({...base,val:250},{...prev,val:150}),EarningsPerShareDiluted:{units:{"USD/shares":[{...base,val:1.35},{...prev,val:1}]}}}}};const c=parseSecCompanyFacts("NVDA",p,now),get=(id:string)=>c.metrics.find(x=>x.id===id)?.value;assert.ok(Math.abs(get("EPS_GROWTH")!-35)<1e-8);assert.equal(get("FCF"),150);assert.equal(get("FCF_GROWTH"),-25);assert.ok(Math.abs(get("GROSS_MARGIN_CHANGE")!+3)<1e-8);assert.equal(get("ROIC_PROXY"),undefined);assert.ok(readFundamentals({version:1,companies:[c]},now).companies[0].metrics.some(m=>m.id==="FCF_GROWTH"));});

test("capital hurdle inputs preserve D&A and cash conversion without fabricating WACC",()=>{const p={cik:1045810,facts:{"us-gaap":{RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:130}),NetCashProvidedByUsedInOperatingActivities:field({...base,val:50}),PaymentsToAcquirePropertyPlantAndEquipment:field({...base,val:45}),DepreciationDepletionAndAmortization:field({...base,val:12})}}};const c=parseSecCompanyFacts("NVDA",p,now),get=(id:string)=>c.metrics.find(x=>x.id===id)?.value;assert.equal(get("FCF"),5);assert.equal(get("CAPEX_DA"),3.75);assert.equal(get("FCF_OCF"),10);assert.equal(get("WACC"),undefined);assert.ok(readFundamentals({version:1,companies:[c]},now).companies[0].metrics.some(m=>m.id==="CAPEX_DA"));});

import {parseEquityPremium,matchedBeta,estimateCapitalCost} from "../core/capital-cost.ts";
test("ERP dates and WACC inputs are qualified",()=>{const now2=new Date("2026-12-05T00:00:00Z");const e=parseEquityPremium("<b>Implied ERP on December 1, 2026 = 4.62% (Trailing 12 month, with adjusted payout)</b>",now2);assert.equal(e.value,4.62);assert.throws(()=>parseEquityPremium("Implied ERP on December 1, 2027 = 4.62% (Trailing 12 month, with adjusted payout)",now2));const r=estimateCapitalCost({id:"US:NVDA",metrics:[]},{status:"LATEST_AVAILABLE",date:"2026-12-04",value:4.9},e,1.2,"2026-12-04",now2);assert.ok(Math.abs(r.costEquity!-10.444)<1e-8);assert.equal(r.wacc,null);assert.ok(r.missing.includes("Marginal debt cost"));assert.equal(matchedBeta([],[],"2026-12-04"),null);});

test("explicit short borrowing and reported shares are not invented",()=>{const instant={end:base.end,filed:base.filed,form:base.form,accn};const p={cik:1045810,facts:{"us-gaap":{RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:130}),LongTermDebtCurrent:field({...instant,val:5}),LongTermDebtNoncurrent:field({...instant,val:50}),ShortTermBorrowings:field({...instant,val:2}),CommonStockSharesOutstanding:{units:{shares:[{...instant,val:100}]}}}}};const c=parseSecCompanyFacts("NVDA",p,now),get=(id:string)=>c.metrics.find(x=>x.id===id)?.value;assert.equal(get("DEBT"),57);assert.equal(get("COMMON_SHARES"),100);delete (p.facts["us-gaap"] as any).ShortTermBorrowings;assert.equal(parseSecCompanyFacts("NVDA",p,now).metrics.find(x=>x.id==="DEBT"),undefined);});

test("stale balance-sheet observations do not masquerade as current capital structure",()=>{const old={end:"2013-05-30",filed:"2013-07-01",form:"10-Q",accn:"0001045810-13-000123"},p={cik:1045810,facts:{"us-gaap":{RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:100}),LongTermDebtCurrent:field({...old,val:5}),LongTermDebtNoncurrent:field({...old,val:50}),ShortTermBorrowings:field({...old,val:2})}}};assert.equal(parseSecCompanyFacts("NVDA",p,now).metrics.find(m=>m.id==="LONG_TERM_DEBT"),undefined);const c=parseSecCompanyFacts("NVDA",p,now),v={...c.metrics[0],id:"DEBT",basis:"POINT_IN_TIME",period:old.end,value:57};assert.ok(!readFundamentals({version:1,companies:[{...c,metrics:[...c.metrics,v]}]},now).companies[0].metrics.some(m=>m.id==="DEBT"));});

test("SEC cover-page shares and fair-value long-term debt remain separate from complete debt",()=>{const instant={end:base.end,filed:base.filed,form:base.form,accn},p={cik:1045810,facts:{dei:{EntityCommonStockSharesOutstanding:{units:{shares:[{...instant,val:100}]}}},"us-gaap":{RevenueFromContractWithCustomerExcludingAssessedTax:field({...base,val:100}),LongTermDebtFairValue:field({...instant,val:25})}}};const c=parseSecCompanyFacts("NVDA",p,now);assert.equal(c.metrics.find(m=>m.id==="COMMON_SHARES")?.value,100);assert.equal(c.metrics.find(m=>m.id==="LONG_TERM_DEBT_FAIR_VALUE")?.value,25);assert.equal(c.metrics.find(m=>m.id==="DEBT"),undefined);});
