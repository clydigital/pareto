import test from "node:test";
import assert from "node:assert/strict";
import {buildYieldDifferentials,signedBand,type YieldSeries} from "../core/yield-differentials.ts";
const now=new Date("2026-12-22T12:00:00Z");
const s=(id:string,rows:{date:string;value:number}[]):YieldSeries=>({id,source:"fixture",url:"https://example.org",rows});
test("FX direction is base minus quote, including EUR proxy and inverted USD pairs",()=>{
 const d="2026-12-21",data={US02Y:s("US02Y",[{date:d,value:4}]),DE02Y:s("DE02Y",[{date:d,value:2}]),JP02Y:s("JP02Y",[{date:d,value:1}])};
 const r=buildYieldDifferentials(data,now);
 assert.equal(r.length,14);
 assert.equal(r.find(x=>x.pair==="EURUSD")?.spread,-200);
 assert.equal(r.find(x=>x.pair==="EURUSD")?.eurProxy,"Germany");
 assert.equal(r.find(x=>x.pair==="USDJPY")?.spread,300);
 assert.equal(r.find(x=>x.pair==="EURUSD")?.bands?.["50W"].color,"grey");
});
test("no unmatched-date forward fill, duplicate identity failure, stale grey",()=>{
 const data={US02Y:s("US02Y",[{date:"2026-12-21",value:4},{date:"2026-12-01",value:4}]),DE02Y:s("DE02Y",[{date:"2026-12-01",value:2}])};
 const r=buildYieldDifferentials(data,now).find(x=>x.pair==="EURUSD")!;
 assert.equal(r.asOf,"2026-12-01");assert.equal(r.status,"STALE");assert.equal(r.bands?.["20D"].color,"grey");
 data.DE02Y.rows.push(data.DE02Y.rows[0]);
 assert.equal(buildYieldDifferentials(data,now)[0].status,"UNAVAILABLE");
});
test("negative and zero spreads remain valid; no warmup or gap means no signal",()=>{
 const rows=Array.from({length:250},(_,i)=>({date:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),value:-200}));
 assert.equal(signedBand(rows,50).ema,-200);
 assert.equal(signedBand(rows,50).position,"INSIDE");
 rows[249].value=0;
 assert.equal(signedBand(rows,50).color,"green");
 assert.equal(signedBand(rows.slice(1),50).color,"grey");
 rows[249].date="2026-12-01";
 assert.equal(signedBand(rows,50).position,"GAPPED_HISTORY");
});
