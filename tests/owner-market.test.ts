import test from "node:test";
import assert from "node:assert/strict";
import {overlayOwnerMarket} from "../web/owner-market.js";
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
