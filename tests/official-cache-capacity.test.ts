import test from "node:test";
import assert from "node:assert/strict";
import {fitsOfficialCache} from "../jobs/official-refresh.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
const now=new Date("2026-12-07T00:00:00Z");
test("source admission retains valid prior observations when cache cannot grow",()=>{
 const entries={existing:cacheEntry("x".repeat(6950000),now)};
 const original=JSON.stringify(entries);
 assert.equal(fitsOfficialCache({},entries,"new",cacheEntry("x".repeat(100000),now)),false);
 assert.equal(fitsOfficialCache({},entries,"existing",cacheEntry("x".repeat(1000),now)),true);
 assert.equal(JSON.stringify(entries),original);
});
