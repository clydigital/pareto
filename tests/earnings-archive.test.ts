import test from "node:test";import assert from "node:assert/strict";
import {readEarningsArchive} from "../core/earnings-archive.ts";
const now=new Date("2026-12-05T12:00:00Z"),r={ticker:"NVDA",company_name:"Fixture issuer",fiscal_period:"Q3 FY2027",filing_day:"2026-11-17",released_at:null,result_status:"partial",metric_key:"revenue",accounting_basis:"SEC_US_GAAP",period_basis:"fiscal_quarter",value_numeric:100,unit:"USD",source_url:"https://www.sec.gov/Archives/example",captured_at:"2026-11-25T12:00:00Z"};
test("archival metrics keep date and accounting identity; no invented release",()=>{
 const a=readEarningsArchive([r,r,{...r,value_numeric:"100"},{...r,source_url:"javascript:bad"},{...r,captured_at:"2027-01-01T00:00:00Z"}],now);
 assert.equal(a.rows.length,1);assert.equal(a.issuers,1);assert.equal(a.rows[0].released_at,null);assert.equal(a.rows[0].filing_day,"2026-11-17");assert.equal(a.rows[0].result_status,"partial");
});
