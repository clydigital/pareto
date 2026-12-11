import test from "node:test";
import assert from "node:assert/strict";
import {priceStructure} from "../core/price-structure.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
import type {History} from "../collectors/us-etf-history.ts";
const now=new Date("2026-12-08T02:00:00Z"),session="2026-12-07";
function fixture():History{
 const bars=[];
 for(let t=Date.parse("2026-01-01");t<=Date.parse(session);t+=86400000){
  const d=new Date(t).toISOString().slice(0,10);
  if(scheduledUsEquityCloseHourET(d)===null)continue;
  const c=100+bars.length/10;bars.push({time:t/1000,open:c-.1,close:c,high:c+.2,low:c-.2});
 }
 return {symbol:"SPY",source:"twelve-data",sourceUrl:"https://twelvedata.com/docs",basis:"provider_close_unverified",retrievedAt:now.toISOString(),expectedSession:session,asOf:session,status:"CURRENT",missingRecentSessions:[],bars};
}
test("native price levels use real period opens, prior completed ranges and matched close",()=>{
 const h=fixture(),p=priceStructure(h,now)!;assert.ok(p);
 const at=(label:string)=>p.levels.find(x=>x.label===label);
 assert.equal(at("Week open")?.date,"2026-12-07");
 assert.equal(at("Month open")?.date,"2026-12-01");
 assert.equal(at("Year open")?.date,"2026-01-02");
 assert.equal(at("Previous close")?.value,h.bars.at(-2)?.close);
 assert.equal(at("Week open")?.value,h.bars.at(-1)?.open);
 assert.ok(p.atr14!>0);
 assert.ok(p.levels.filter(l=>l.label.startsWith("Month open")).length===6);
 assert.equal(p.above?.value>p.close,true);
 assert.equal(p.below?.value<p.close,true);
});
test("missing sessions and close-only rows cannot fabricate OHLC references",()=>{
 const h=fixture();
 const gap={...h,bars:h.bars.filter(b=>new Date(b.time*1000).toISOString().slice(0,10)!=="2026-12-01")};
 const p=priceStructure(gap,now)!;
 assert.equal(p.levels.some(l=>l.label==="Month open"),false);
 assert.equal(p.returns[5],null);
 const closeOnly={...h,bars:h.bars.map(b=>({time:b.time,close:b.close}))};
 const c=priceStructure(closeOnly,now)!;
 assert.ok(c.levels.every(l=>l.kind==="CLOSE"));
 assert.equal(c.atr14,null);
 assert.equal(priceStructure({...h,status:"STALE"},now),null);
});
