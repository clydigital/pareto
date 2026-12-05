import test from "node:test";import assert from "node:assert/strict";
import {parseTwseRevenue} from "../collectors/twse-revenue.ts";
import {readFundamentals} from "../core/fundamentals-intelligence.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
const now=new Date("2026-12-06T00:00:00Z"),row={"出表日期":"1151117","資料年月":"11510","公司代號":"2330","公司名稱":"台積電","營業收入-當月營收":"586890319","營業收入-上月營收":"511857399","營業收入-去年當月營收":"367473051","營業收入-上月比較增減(%)":"14.658949962741477","營業收入-去年同月增減(%)":"59.709757600700904"};
test("TWSE TSMC exact issuer, currency, month and table-date provenance",()=>{
 const c=parseTwseRevenue([row],now);assert.equal(c.id,"TW:2330");assert.equal(c.currency,"TWD");assert.equal(c.metrics[0].value,586890319000);assert.equal(c.metrics[0].basis,"MONTH");assert.equal(c.metrics[0].period,"2026-10");assert.equal(c.metrics[0].publishedAt,now.toISOString());assert.ok(c.metrics[0].source.includes("2026-11-17"));
 assert.ok(Math.abs(Number(c.metrics[1].value)-59.7097576)<.001);
 assert.throws(()=>parseTwseRevenue([row,row],now));assert.throws(()=>parseTwseRevenue([{...row,"資料年月":"11512"}],now));assert.throws(()=>parseTwseRevenue([{...row,"公司名稱":"Other"}],now));assert.throws(()=>parseTwseRevenue([{...row,"營業收入-去年同月增減(%)":"0"}],now));
 const official=mergeOfficial({},{},{},{version:1,entries:{"twse-revenue-2330":cacheEntry(c,now)}},now);
 assert.equal(readFundamentals(official.fundamentals,now).coverage.withMetrics,1);
});
