import test from "node:test";
import assert from "node:assert/strict";
import {overlayOwnerMarket,refreshCollectionWatchdog,ownerAdanos} from "../web/owner-market.js";
const now=Date.parse("2026-12-07T00:00:00Z"),session="2026-12-04";
const base={publicResearch:true,expectedSession:session,rows:[],macro:{metrics:[]},researchVault:{reports:[{marker:"MP-fixture"}]},portfolio:{items:[]},hostedNotice:"Public"};
const owner={revision:12,snapshot:{version:1,hostedScope:"MARKET_AND_OFFICIAL",generatedAt:"2026-12-06T22:29:30.477Z",expectedSession:session,rows:[{symbol:"SPY",price:728,returns:{1:-1.5},scan:{observations:[]},momentum:[]}],bulkMarket:{sectorCells:33},portfolio:{secret:1},researchVault:{secret:1},token:"never-copy"}};
test("owner market overlay preserves public research and excludes account state",()=>{
 const next=overlayOwnerMarket(base,owner,now);
 assert.equal(next.rows[0].price,728);assert.equal(next.bulkMarket.sectorCells,33);assert.equal(next.privateMarket.revision,12);
 assert.equal(next.portfolio,base.portfolio);assert.equal(next.researchVault,base.researchVault);assert.equal(next.token,undefined);
 assert.equal(base.rows.length,0);
});
test("private data cannot overlay the wrong session or invalid snapshot",()=>{
 assert.equal(overlayOwnerMarket(base,{...owner,snapshot:{...owner.snapshot,expectedSession:"2026-12-03"}},now),base);
 assert.equal(overlayOwnerMarket(base,{...owner,snapshot:{...owner.snapshot,generatedAt:"2026-12-08T00:00:00Z"}},now),base);
 assert.equal(overlayOwnerMarket(base,null,now),base);
});

test("owner Compass ages recent direct quotes at read time without mutating snapshot or counting proxies",()=>{
 const quotes=[
 {id:"USDJPY",status:"RECENT",price:160,changePct:1,observedAt:"2026-12-06T23:40:00Z"},
 {id:"EURUSD",status:"RECENT",price:1.08,changePct:.1,observedAt:"2026-12-06T23:58:00Z"},
 {id:"SEMIS",status:"LAST_SESSION",price:440,changePct:-6,observedAt:"2026-12-04T20:59:00Z"},
 {id:"SPX",status:"UNAVAILABLE",price:null,observedAt:null,changePct:null},
 {id:"NDX",status:"UNAVAILABLE",price:null,observedAt:null,changePct:null},
 {id:"XAUUSD",status:"RECENT",price:3700,changePct:1,observedAt:"2026-12-07T00:01:00Z"}];
 const row={...owner,snapshot:{...owner.snapshot,generatedAt:"2026-12-06T23:59:00Z",compassQuotes:quotes,compassQuoteCoverage:{available:4,total:6}}};
 const next=overlayOwnerMarket(base,row,now);
 assert.equal(next.compassQuoteCoverage.available,2);assert.equal(next.compassQuotes[0].status,"STALE");
 assert.equal(next.compassQuotes[0].changePct,null);assert.equal(next.compassQuotes[1].status,"RECENT");
 assert.equal(next.compassQuotes[5].status,"UNAVAILABLE");assert.equal(quotes[0].status,"RECENT");
});

test("watchdog ages a real scheduled receipt independently of manual revision and session rollover",()=>{
 const receipt={lastScheduledSlot:"2026-12-07T01:47:00Z",lastScheduledCommitAt:"2026-12-07T02:00:00Z",lastAcquiredMarketAt:"2026-12-07T02:00:00Z",marketOutcome:"ACQUIRED",bulkOutcome:"NOT_DUE",private:"do-not-copy"};
 assert.equal(refreshCollectionWatchdog(receipt,Date.parse("2026-12-07T10:16:00Z"))?.status,"SCHEDULE_COMMIT_VERIFIED");
 assert.equal(refreshCollectionWatchdog(receipt,Date.parse("2026-12-07T10:18:00Z"))?.status,"MISSED_OR_DELAYED");
 const stale={...owner,snapshot:{...owner.snapshot,collectionWatchdog:receipt}};
 const next=overlayOwnerMarket({...base,expectedSession:"2026-12-07"},stale,Date.parse("2026-12-08T02:00:00Z"));
 assert.equal(next.collectionWatchdog?.status,"MISSED_OR_DELAYED");assert.equal(next.privateMarket,undefined);assert.equal(next.rows.length,0);assert.equal(next.collectionWatchdog?.private,undefined);
 assert.equal(refreshCollectionWatchdog({lastScheduledCommitAt:null},now)?.status,"UNVERIFIED");
});


test("owner watchdog retains bounded delayed-slot receipt and ages it normally",()=>{const r={lastScheduledSlot:"2026-12-07T08:47:00Z",lastScheduledCommitAt:"2026-12-07T10:35:17Z",lastSlotDelayMinutes:107};const t=Date.parse("2026-12-07T10:36:00Z");assert.equal(refreshCollectionWatchdog(r,t)?.lastSlotDelayMinutes,107);assert.equal(refreshCollectionWatchdog(r,t)?.status,"SCHEDULE_COMMIT_VERIFIED");assert.equal(refreshCollectionWatchdog(r,Date.parse("2026-12-07T17:18:00Z"))?.status,"MISSED_OR_DELAYED");assert.equal(refreshCollectionWatchdog({...r,lastSlotDelayMinutes:999},t)?.lastSlotDelayMinutes,null);});


test("browser watchdog ages the same new schedule and rejects obsolete slot identities",()=>{
 const r={lastScheduledSlot:"2026-12-08T04:30:00Z",lastScheduledCommitAt:"2026-12-08T06:17:00Z",lastSlotDelayMinutes:107};
 assert.equal(refreshCollectionWatchdog(r,Date.parse("2026-12-08T06:18:00Z"))?.status,"SCHEDULE_COMMIT_VERIFIED");
 assert.equal(refreshCollectionWatchdog(r,Date.parse("2026-12-08T12:01:00Z"))?.expectedSlot,"2026-12-08T10:30:00.000Z");
 assert.equal(refreshCollectionWatchdog(r,Date.parse("2026-12-08T12:01:00Z"))?.status,"MISSED_OR_DELAYED");
 assert.equal(refreshCollectionWatchdog({...r,lastScheduledSlot:"2026-12-08T08:47:00Z",lastScheduledCommitAt:"2026-12-08T09:00:00Z"},Date.parse("2026-12-08T09:01:00Z"))?.status,"MISSED_OR_DELAYED");
});

test("Stocktwits metadata stays owner-only and does not depend on current market session",()=>{
 const row={...owner,snapshot:{...owner.snapshot,expectedSession:"2026-12-03",stocktwitsNews:{status:"UPDATED",successAt:"2026-12-06T23:00:00Z",attemptedAt:"2026-12-06T23:00:00Z",raw:"not copied",rows:[
 {id:"a",title:"Fixture",url:"https://stocktwits.com/news-articles/markets/equity/fixture?tracking=1",publishedAt:"2026-12-06T22:00:00Z",retrievedAt:"2026-12-06T23:00:00Z",content_html:"not copied"},
 {id:"b",title:"Unsafe",url:"https://evil.example/news-articles/b",retrievedAt:"2026-12-06T23:00:00Z"},
 {id:"c",title:"Expired",url:"https://stocktwits.com/news-articles/c",retrievedAt:"2026-12-01T00:00:00Z"}]}}};
 const next=overlayOwnerMarket(base,row,now);
 assert.equal(next.privateMarket,undefined);assert.equal(next.rows,base.rows);
 assert.equal(next.stocktwitsNews.rows.length,1);assert.equal(next.stocktwitsNews.rows[0].url,"https://stocktwits.com/news-articles/markets/equity/fixture");
 assert.equal(next.stocktwitsNews.raw,undefined);assert.equal(next.stocktwitsNews.rows[0].content_html,undefined);assert.equal(overlayOwnerMarket(base,null,now).stocktwitsNews,undefined);
});

test("Adanos is rights-gated, bounded and stripped to private dated sentiment fields",()=>{
 const observation={symbol:"TEST",source:"x",from:"2026-12-01",to:"2026-12-06",retrievedAt:"2026-12-06T23:00:00Z",buzz:50,trend:"rising",mentions:100,sentiment:0.1,bullishPct:30,bearishPct:20,raw:"do not copy"};
 const p={version:1,licensedForPrivateDisplay:true,rows:[observation]};
 assert.equal(ownerAdanos(p,now)?.rows.length,1);
 assert.equal(ownerAdanos(p,now)?.rows[0].raw,undefined);
 assert.equal(ownerAdanos({...p,licensedForPrivateDisplay:false},now),null);
 assert.equal(ownerAdanos({...p,rows:[observation,observation]},now),null);
 assert.equal(ownerAdanos({...p,rows:[{...observation,bullishPct:99}]},now),null);
 assert.equal(ownerAdanos({...p,rows:[{...observation,to:"2026-12-07"}]},now),null);
 assert.equal(ownerAdanos({...p,rows:[{...observation,source:"polymarket"}]},now),null);
 assert.equal(ownerAdanos(p,Date.parse("2026-12-11T00:00:00Z"))?.rows.length,0);
 const next=overlayOwnerMarket(base,{...owner,snapshot:{...owner.snapshot,adanosSentiment:p}},now);
 assert.equal(next.adanosSentiment?.rows.length,1);
 assert.equal(overlayOwnerMarket(base,null,now).adanosSentiment,undefined);
 assert.equal(base.adanosSentiment,undefined);
});

test("Adanos expiry uses the end of the inclusive UTC window and retrieval cap independently",()=>{
 const row={symbol:"TEST",source:"x",from:"2026-12-01",to:"2026-12-06",retrievedAt:"2026-12-08T12:00:00Z",buzz:50,trend:"rising",mentions:100,sentiment:0.1,bullishPct:30,bearishPct:20};
 const packet={version:1,licensedForPrivateDisplay:true,rows:[row]};
 assert.equal(ownerAdanos(packet,Date.parse("2026-12-10T12:00:00Z"))?.rows.length,1);
 assert.equal(ownerAdanos(packet,Date.parse("2026-12-11T00:00:00Z"))?.rows.length,0);
 assert.equal(ownerAdanos({...packet,rows:[{...row,retrievedAt:"2026-12-07T00:00:00Z"}]},Date.parse("2026-12-10T00:00:00Z"))?.rows.length,0);
});

test("owner stress is narrowly projected, independent of cash session, and absent on public read",()=>{
 const stress={status:"UPDATED",successAt:"2026-12-06T23:00:00Z",raw:"not copied",value:{basis:"WEEKLY_CURRENT_VINTAGE",series:[{id:"STLFSI4",latest:{date:"2026-12-04",value:-.4,raw:"not copied"},observations:[{date:"2026-11-27",value:-.6},{date:"2026-12-04",value:-.4,raw:"not copied"}]}]}};
 const row={...owner,snapshot:{...owner.snapshot,expectedSession:"2026-12-03",keylessMacro:{financialStress:stress,tff:{raw:"not copied"}},keylessSocial:{raw:"not copied"}}};
 const next=overlayOwnerMarket(base,row,now);
 assert.equal(next.ownerFinancialStress?.value.series[0].latest.value,-.4);
 assert.equal(next.privateMarket,undefined);assert.equal(next.keylessMacro,undefined);assert.equal(next.keylessSocial,undefined);
 assert.ok(!JSON.stringify(next.ownerFinancialStress).includes("not copied"));
 assert.equal(overlayOwnerMarket(base,null,now).ownerFinancialStress,undefined);
 assert.equal(overlayOwnerMarket(base,row,now+15*86400000).ownerFinancialStress,undefined);
});

test("system liquidity survives market session rollover but remains owner-only and recomputed",()=>{
 const history=[{date:"2026-11-25",assets:6800,tga:800,rrp:10,net:5990,reserves:2950},{date:"2026-12-02",assets:6700,tga:600,rrp:0,net:6100,reserves:3100}];
 const sources=[["FED_ASSETS","WALCL"],["US_TGA","WTREGEN"],["US_RRP","RRPONTSYD"],["US_RESERVES","WRESBAL"]].map(([id,ticker])=>({id,ticker,date:"2026-12-02",value:1,observedAt:"2026-12-03T22:00:00Z"}));
 const liquidity={version:1,basis:"WEDNESDAY_MIXED_BASIS_USD_BN",history,sources,changes:{w1:{net:9999}},raw:"private"};
 const row={...owner,snapshot:{...owner.snapshot,expectedSession:"2026-12-03",macro:{metrics:[],liquidity,raw:"private"}}};
 const next=overlayOwnerMarket(base,row,now);
 assert.equal(next.ownerSystemLiquidity?.latest?.net,6100);assert.equal(next.ownerSystemLiquidity?.changes.w1?.net,110);assert.equal(next.privateMarket,undefined);
 assert.equal(next.macro,base.macro);assert.equal(next.ownerSystemLiquidity?.raw,undefined);
 assert.equal(overlayOwnerMarket(base,null,now).ownerSystemLiquidity,undefined);
 assert.equal(overlayOwnerMarket(base,row,now+10*86400000).ownerSystemLiquidity?.status,"STALE_OR_LAGGED");
 assert.equal(overlayOwnerMarket(base,{...row,snapshot:{...row.snapshot,macro:{liquidity:{...liquidity,history:[...history,{...history[1],net:9999}]}}}},now).ownerSystemLiquidity,undefined);
});
