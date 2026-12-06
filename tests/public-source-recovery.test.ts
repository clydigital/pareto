import test from "node:test";
import assert from "node:assert/strict";
import {parseFunding,parseDailyTga,parseExpandedCot,parseBankFeed,documentDelta,recoveryHealth,fetchRecovery} from "../collectors/public-source-recovery.ts";
const now=new Date("2026-12-07T00:00:00Z");
const rate={effectiveDate:"2026-12-03",type:"SOFR",percentRate:3.62,volumeInBillions:3000,revisionIndicator:""};
test("NY Fed identity, volume, no duplicate/future observations",()=>{
 assert.equal(parseFunding({refRates:[rate]},"SOFR",now)[0].percent,3.62);
 assert.throws(()=>parseFunding({refRates:[rate]},"EFFR",now));
 assert.throws(()=>parseFunding({refRates:[rate,rate]},"SOFR",now));
 assert.throws(()=>parseFunding({refRates:[{...rate,effectiveDate:"2026-12-08"}]},"SOFR",now));
});
const cash={record_date:"2026-12-03",account_type:"Treasury General Account (TGA) Closing Balance",table_nbr:"I",src_line_nbr:"4",open_today_bal:"888126",close_today_bal:"null"};
test("Treasury daily closing row exact identity and millions-to-billions conversion",()=>{
 assert.equal(parseDailyTga({data:[cash]},now)[0].usdBillions,888.126);
 assert.throws(()=>parseDailyTga({data:[{...cash,account_type:"Opening balance"}]},now));
 assert.throws(()=>parseDailyTga({data:[{...cash,close_today_bal:"1"}]},now));
 assert.throws(()=>parseDailyTga({data:[{...cash,open_today_bal:"null"}]},now));
});
const cot={cftc_contract_market_code:"097741",report_date_as_yyyy_mm_dd:"2026-12-01T00:00:00",open_interest_all:"1000",lev_money_positions_long:"400",lev_money_positions_short:"500"};
test("COT exact report family, normalized net and missing coverage",()=>{
 const r=parseExpandedCot([cot],"TFF",now);
 assert.equal(r.series[0].netPctOI,-10);
 assert.equal(recoveryHealth(r,"cftc-tff",now).status,"PARTIAL");
 assert.throws(()=>parseExpandedCot([cot],"DISAGG",now));
 assert.throws(()=>parseExpandedCot([cot,cot],"TFF",now));
 assert.throws(()=>parseExpandedCot([{...cot,lev_money_positions_long:"1001"}],"TFF",now));
 const mm=parseExpandedCot([{...cot,cftc_contract_market_code:"088691",m_money_positions_long_all:"400",m_money_positions_short_all:"300"}],"DISAGG",now);
 assert.equal(mm.series[0].category,"MANAGED_MONEY");
});
test("RSS accepts exact official host and dated items, rejects entity definitions",()=>{
 const item=(url:string)=>"<item><title>Policy &amp; outlook</title><link>"+url+"</link><pubDate>Fri, 04 Dec 2026 16:00:00 GMT</pubDate></item>";
 const r=parseBankFeed("<rss><channel>"+item("https://www.federalreserve.gov/news.htm")+item("https://evil.example/a")+"</channel></rss>","fed",now);
 assert.equal(r.length,1);assert.equal(r[0].title,"Policy & outlook");
 assert.equal(recoveryHealth({items:r},"fed-policy-rss",now).status,"METADATA_ONLY");
 assert.throws(()=>parseBankFeed("<!DOCTYPE rss><rss/>","fed",now));
});
test("document deltas ignore whitespace but retain material changed paragraphs",()=>{
 const d=documentDelta(["Policy rate   unchanged","Inflation high"],["Policy rate unchanged","Inflation eased"]);
 assert.deepEqual(d.removed,[1]);assert.deepEqual(d.added,[1]);
 assert.notEqual(d.previousHash,d.currentHash);
});
test("successful check does not refresh old effective dates",()=>{
 const v={rows:parseFunding({refRates:[{...rate,effectiveDate:"2026-08-07"}]},"SOFR",now)};
 assert.equal(recoveryHealth(v,"nyfed-sofr",now).status,"LAGGED");
 assert.equal(recoveryHealth(v,"nyfed-sofr",now).sourceAt,"2026-08-07");
 assert.equal(recoveryHealth(null,"nyfed-sofr",now).status,"UNAVAILABLE");
});
test("bounded keyless fetch with documented rate path",async()=>{
 const t=(async(u:URL)=>{assert.equal(u.href,"https://markets.newyorkfed.org/api/rates/secured/sofr/last/20.json");return new Response(JSON.stringify({refRates:[rate]}));}) as typeof fetch;
 const r=await fetchRecovery("nyfed-sofr",t,now);assert.equal(r.source,"Federal Reserve Bank of New York");
});
