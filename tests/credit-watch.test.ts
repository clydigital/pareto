import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {BULK_SYMBOLS} from "../collectors/massive-bulk-market.ts";
const app=readFileSync(new URL("../web/app.js",import.meta.url),"utf8"),ctx=vm.createContext({});
vm.runInContext(app.slice(app.indexOf("/* Credit watch v1:"),app.indexOf("/* End credit watch v1 */")),ctx);
const session="2026-12-09";
const row=(symbol:string,ret:number)=>({symbol,session,status:"COMPLETED_CLOSE",close:100,returns:{1:ret,3:ret,5:ret}});
test("credit ratios are exact matched price returns, not differences or OAS",()=>{
 const s={expectedSession:session,bulkMarket:{session,rows:[row("HYG",5),row("LQD",10),row("IEI",0)]}};
 const m=ctx.creditWatchModel(s);
 assert.ok(Math.abs(m[0].returns[5]-(1.05/1.10-1)*100)<1e-9);
 assert.equal(m[0].state,"FALLING");assert.equal(m[1].state,"RISING");
 assert.equal(m[2].state,"UNAVAILABLE");assert.equal(m[2].returns[5],null);
 assert.equal(ctx.creditWatchModel({...s,expectedSession:"2026-12-10"})[0].returns[5],null);
 assert.ok(BULK_SYMBOLS.includes("IEI"));
});
test("watch is wired to both macro conditions and stress; all OAS codes are source links",()=>{
 assert.match(app,/financialStressPanel\(snapshot\)\+creditWatchPanel\(snapshot\)/);
 assert.match(app,/overviewEvidenceGroup\("Financial conditions evidence",creditWatchPanel\(snapshot\)/);
 for(const id of ["BAMLH0A0HYM2","BAMLH0A3HYC","BAMLC0A0CM","BAMLC0A4CBBB"])assert.ok(app.includes(id));
});
