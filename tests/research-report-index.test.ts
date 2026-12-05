import test from "node:test";
import assert from "node:assert/strict";
import {readReportIndex} from "../web/research-report-index.js";
const row={lane:"MACRO",status:"RECOVERED",marker:"fixture",report_day:"2026-12-04",title:"Example",summary:"Example summary",limitations:"Partial evidence",report_url:"https://docs.google.com/document/d/fixture_123456/edit"};
test("valid pointer, no arbitrary attributes or owner identifiers",()=>{assert.deepEqual(readReportIndex([{...row,owner_id:"secret",html_content:"<script>"}]),[row]);assert.deepEqual(readReportIndex([]),[]);});
test("reject unsafe URLs, malformed records, duplicate IDs and oversized collections",()=>{for(const url of ["javascript:alert(1)","https://docs.google.com.evil.test/document/d/fixture_123456/edit","https://docs.google.com/document/d/fixture_123456/edit?x=1"])assert.throws(()=>readReportIndex([{...row,report_url:url}]));assert.throws(()=>readReportIndex([row,row]));assert.throws(()=>readReportIndex([{...row,status:"CURRENT"}]));assert.throws(()=>readReportIndex(Array(26).fill(row)));});

test("no-login report reader exposes content, not owner or private URLs",()=>{const got=readReportIndex([{...row,body:"Verified finding",owner_id:"secret"}],Date.now(),true);assert.equal(got[0].report_url,null);assert.equal(got[0].body,"Verified finding");assert.equal(Object.hasOwn(got[0],"owner_id"),false);});
