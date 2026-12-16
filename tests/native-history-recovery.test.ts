import test from "node:test";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {collectHostedMarket,planHostedMarket,planRecoveryMarket,HISTORY,NATIVE_CORE,COMPASS,QUOTES} from "../jobs/hosted-market-pilot.ts";
import {packTwelveHistory,parseTwelveHistory,historyAssetType} from "../collectors/twelve-data-history.ts";
import {scheduledUsEquityCloseHourET} from "../core/bluebelly-us-equity-trading-calendar.ts";
const now=new Date("2026-12-11T03:35:00Z"),priorTime=new Date("2026-12-10T03:35:00Z");
const dates:string[]=[];
for(let t=Date.parse("2026-12-10");dates.length<1401;t-=86400000){
 const d=new Date(t).toISOString().slice(0,10);if(scheduledUsEquityCloseHourET(d)!==null)dates.unshift(d);
}
const values=dates.map((datetime,i)=>({datetime,open:100+i/100,high:101+i/100,low:99+i/100,close:100+i/100,volume:10000+i}));
const meta=(s:any)=>({symbol:s,interval:"1day",currency:"USD",type:historyAssetType(s),exchange_timezone:"America/New_York",mic_code:"ARCX"});
const baseline=(s:any)=>packTwelveHistory(s,{provider:"Twelve Data",retrievedAt:priorTime.toISOString(),provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",adjustmentRequested:"splits",reconciliationRequired:true,payload:{status:"ok",meta:meta(s),values:values.slice(0,-1)}},priorTime);
const allAttempts=()=>Object.fromEntries([...HISTORY.map(s=>"history|"+s),...COMPASS.map(s=>"compass|"+s),...QUOTES.map(s=>"quote|"+s)].map(k=>[k,now.toISOString()]));
test("automatic full reconciliation retains longer non-study history and exact listing within a single slot",async()=>{
 const prior=baseline("XLY"),lastTried=allAttempts();delete lastTried["history|XLY"];
 const cache={version:1,entries:{"market-pilot":{value:{history:{XLY:prior},lastTried}}}};
 let calls=0;
 const transport=(async(input:URL|string)=>{
  calls++;const u=new URL(String(input));assert.equal(u.searchParams.get("symbol"),"XLY");assert.equal(u.searchParams.get("mic_code"),"ARCX");assert.equal(u.searchParams.get("outputsize"),"1405");
  return new Response(JSON.stringify({status:"ok",meta:meta("XLY"),values}));
 }) as typeof fetch;
 const r=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},transport,()=>now);
 assert.equal(calls,1);assert.equal(r.receipt.attempts,1);assert.equal(r.receipt.results[0].status,"ACQUIRED");
 const raw=(r.cache as any).entries["market-pilot"].value.history.XLY;
 assert.equal(parseTwelveHistory("XLY",raw,now).status,"CURRENT");assert.equal(parseTwelveHistory("XLY",raw,now).bars.length,1401);assert.notEqual(raw.reconciliationRequired,true);
 const bad=(async()=>new Response(JSON.stringify({status:"ok",meta:{...meta("XLY"),mic_code:"XNYS"},values}))) as typeof fetch;
 const rejected=await collectHostedMarket(cache,{PARETO_MARKET_APPROVED:"yes",TWELVEDATA_API_KEY:"fixture"},bad,()=>now);
 assert.equal(rejected.receipt.results[0].status,"UNAVAILABLE");assert.deepEqual(parseTwelveHistory("XLY",(rejected.cache as any).entries["market-pilot"].value.history.XLY,now).bars,parseTwelveHistory("XLY",prior,now).bars);
});
test("native core priority stays within existing request cap and normal attempt cooldown",()=>{
 const history={...Object.fromEntries(HISTORY.slice(0,35).map(s=>[s,{}])),UUP:baseline("UUP"),TLT:baseline("TLT")};
 const lastTried=Object.fromEntries(HISTORY.map(s=>["history|"+s,"2026-12-10T03:35:00Z"]));lastTried["history|UUP"]="2026-12-09T03:35:00Z";lastTried["history|TLT"]="2026-12-09T03:35:00Z";
 const p=planHostedMarket({version:1,entries:{"market-pilot":{value:{history,lastTried}}}},now);
 assert.ok(p.length<=6);assert.equal(new Set(p.map(j=>j.key)).size,p.length);assert.ok(p.some(j=>j.lane==="history"&&["UUP","TLT"].includes(j.symbol)));assert.ok(NATIVE_CORE.includes("HYG")&&NATIVE_CORE.includes("LQD"));
 lastTried["history|UUP"]=now.toISOString();lastTried["history|TLT"]=now.toISOString();
 const cooled=planHostedMarket({version:1,entries:{"market-pilot":{value:{history,lastTried}}}},now);
 assert.ok(cooled.every(j=>!["history|UUP","history|TLT"].includes(j.key)));
});

test("admitted native market collection runs before optional enrichment and exactly once",()=>{
 const worker=readFileSync(new URL("../jobs/persistent-official-oidc.ts",import.meta.url),"utf8");
 const market=worker.indexOf('stage("INDIVIDUAL_MARKET"');
 assert.ok(market>worker.indexOf('stage("RELEASE_PRIORITY"'));
 for(const stage of ["OFFICIAL_FUNDAMENTALS","KEYLESS_SOCIAL","INDEX_BREADTH","INDUSTRY_RSS"]){
  assert.ok(worker.indexOf('stage("'+stage+'"',worker.indexOf('stage("GROUPED_CLOSES"'))>market,stage);
 }
 assert.equal((worker.match(/market=await collectHostedMarket\(/g)||[]).length,1);
});

test("populated decision desk prioritizes three due native core repairs including study symbols",()=>{
 const history={...Object.fromEntries(HISTORY.map(s=>[s,{}])),SPY:baseline("SPY"),QQQ:baseline("QQQ"),TLT:baseline("TLT")};
 const lastTried=Object.fromEntries(HISTORY.map(s=>["history|"+s,"2026-12-10T03:35:00Z"]));
 for(const s of ["SPY","QQQ","TLT"])lastTried["history|"+s]="2026-12-09T03:35:00Z";
 const p=planHostedMarket({version:1,entries:{"market-pilot":{value:{history,lastTried}}}},now);
 assert.equal(p.length,6);assert.equal(new Set(p.map(j=>j.key)).size,6);
 for(const s of ["SPY","QQQ","TLT"])assert.ok(p.some(j=>j.key==="history|"+s),s);
 assert.ok(p.some(j=>j.lane==="history"&&!NATIVE_CORE.includes(j.symbol as any)));
 assert.equal(p.filter(j=>j.lane==="compass"||j.lane==="quote").length,2);
 assert.ok(p.every(j=>j.lane!=="weekly"));
});


test("conditional recovery prioritizes persisted history gaps, respects the existing cooldown and six-call cap",()=>{
 const symbols=["XLRE","PWR","SPY","QQQ","SMH","GLD","HYG","LQD","TLT","RSP","UUP","IWM"];
 const gaps=symbols.map(symbol=>({symbol,priority:NATIVE_CORE.includes(symbol as any)?1:symbol==="XLRE"?2:3,reasons:["D20_D50_UNAVAILABLE"]}));
 gaps.push({symbol:"DIA",priority:2,reasons:["GROUPED_CLOSE_MISSING"]});
 gaps.push({symbol:"UNKNOWN_SYMBOL",priority:1,reasons:["HISTORY_MISSING"]});
 const cache={version:1,technicalRefresh:{version:3,session:"2026-12-10",gaps},entries:{"market-pilot":{value:{history:{},lastTried:{"history|SPY":now.toISOString(),"history|QQQ":"2026-12-10T22:35:00Z"}}}}};
 const plan=planRecoveryMarket(cache,now);
 assert.equal(plan.length,6);assert.equal(new Set(plan.map(j=>j.key)).size,6);
 assert.ok(plan.every(j=>j.lane==="history"&&NATIVE_CORE.includes(j.symbol as any)&&!["SPY","QQQ"].includes(j.symbol)));
 cache.technicalRefresh.gaps=gaps.filter(g=>["SPY","QQQ","XLRE","DIA","UNKNOWN_SYMBOL"].includes(g.symbol));
 assert.deepEqual(planRecoveryMarket(cache,now).map(j=>j.symbol),["XLRE"]);
 cache.technicalRefresh.gaps=[];
 assert.deepEqual(planRecoveryMarket(cache,now),[]);
});
