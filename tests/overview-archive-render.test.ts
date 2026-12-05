import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
const src=readFileSync(new URL("../web/app.js",import.meta.url),"utf8");
function extract(name,next){const start=src.indexOf("function "+name+"("),end=src.indexOf("\nfunction "+next+"(",start);assert.ok(start>=0&&end>start);return src.slice(start,end);}
test("overview distinguishes connected historical archives from current portfolio",()=>{
 const code=extract("powerPreview","brainPanel");
 const run=(snapshot)=>runInNewContext(code+"\npowerPreview()",{snapshot,esc:String,card:(_t,b)=>b,empty:String,pageLink:()=>"",psLabel:String});
 const empty={portfolio:{status:"UNAVAILABLE"}};
 assert.match(run(empty),/No authorized portfolio or decision archive connected/);
 const archived=run({...empty,portfolioArchive:{status:"HISTORICAL",holdings:[{}],watchlist:[{},{}],holdingsAsOf:"2026-10-02"},powerStackReview:{status:"HISTORICAL",decisionWatch:[{}],history:[{},{}],asOf:"2026-12-03"}});
 assert.match(archived,/1 recorded positions/);assert.match(archived,/2 archived watchlist items/);assert.match(archived,/1 dated research items/);assert.match(archived,/Current portfolio, cash and allocations unverified/);assert.doesNotMatch(archived,/No authorized portfolio/);
});
test("EMA displayed row has same column count as header with 4H deferred",()=>{
 const code=extract("v05Ema",src.slice(src.indexOf("\nfunction ",src.indexOf("function v05Ema("))+10).split("(")[0]);
 let checked=false;
 runInNewContext(code+"\nv05Ema()",{visible:()=>[{price:1,symbol:"TEST",status:"INDICATIVE",momentum:[]}],momentumFilter:"All",period:20,btn:()=>"",filterBar:()=>"",ticker:()=>"",fmt:()=>"",band:()=>null,momentumCell:()=>"",fourCell:()=>"",technicalDesk:()=>"",card:(_t,b)=>b,table:(headers,rows)=>{assert.equal(rows[0].length,headers.length);checked=true;return "";}});
 assert.ok(checked);
});
