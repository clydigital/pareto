import {parsePizzinoBtc} from "../core/pizzino-signal-watch.ts";
// Private history maintenance: connector-powerstack-daily-20261215-c (three exact US listing histories; existing seed validation and cache limit unchanged).
import {extendedPeriodBands} from "../core/universe-daily.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {repackPrivateMarketCache} from "./private-cache-repack.ts";
import {importBulkMarketSeed} from "../collectors/massive-bulk-market.ts";
import {HISTORY,marketInput} from "./hosted-market-pilot.ts";
import {parseTwelveHistory,packTwelveHistory,historyAssetType} from "../collectors/twelve-data-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
import {COMPASS_SPECS,parseCompassQuote,type CompassId} from "../collectors/compass-quotes.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
export function importMarketSeed(cache:unknown,raw:unknown,now:Date){
 const c=obj(cache),s=obj(raw);
 if(s.kind==="PIZZINO_BTC_CONNECTOR"){
  const captured=new Date(s.retrievedAt),expected=new Date(+now-86400000).toISOString().slice(0,10);
  if(c.version!==1||!/^connector-pizzino-btc-[0-9]{8}-[0-9]{4}$/.test(s.id??"")||s.provider!=="Binance spot BTCUSDT"||Object.keys(s).sort().join(",")!=="id,kind,provider,raw,retrievedAt"||!Number.isFinite(+captured)||+captured>+now||+now-+captured>86400000)throw Error("Invalid BTC seed envelope");
  const bars=parsePizzinoBtc(s.raw,captured);if(bars.length<255||bars.at(-1)!.date!==expected||s.raw.length!==bars.length)throw Error("BTC seed not complete/current");
  const old=c.pizzinoBtc,oldClock=Date.parse(old?.successAt??"");
  if(Number.isFinite(oldClock)&&oldClock>=+captured)return {payload:{...c,connectorSeedId:s.id},results:[{id:"BTCUSDT",status:"RETAINED_NEWER"}]};
  const payload={...c,connectorSeedId:s.id,pizzinoBtc:{provider:s.provider,attemptedAt:captured.toISOString(),successAt:captured.toISOString(),raw:s.raw}};
  if(Buffer.byteLength(JSON.stringify(payload))>6900000)throw Error("BTC seed cache limit");
  return {payload,results:[{id:"BTCUSDT",status:"ACQUIRED"}]};
 }
 if(s.kind==="TWELVE_PERIOD_CLOSE_CONNECTOR"){
  if(c.version!==1||typeof s.id!=="string"||!/^connector-[A-Za-z0-9-]{1,80}$/.test(s.id)||!Number.isFinite(Date.parse(s.retrievedAt))||Date.parse(s.retrievedAt)>+now||!Array.isArray(s.records)||s.records.length<1||s.records.length>6)throw Error("Invalid period seed");
  const p=marketInput(c),stored={...obj(c.higherPeriodHistory)},seen=new Set<string>(),results:{id:string;status:string}[]=[];
  for(const x of s.records){
   const r=obj(x),m=obj(r.reference),symbol=r.symbol as typeof HISTORY[number],id=symbol+"|"+r.interval;
   if(!HISTORY.includes(symbol)||seen.has(id))throw Error("Invalid period identity");seen.add(id);
   try{
    const prior=obj(p.history[symbol]),meta=obj(obj(prior.payload).meta);
    if(m.symbol!==symbol||m.currency!=="USD"||m.instrument_type!==historyAssetType(symbol)||!["United States","US"].includes(m.country)||m.exchange_timezone!=="America/New_York"||!mics.has(m.mic_code)||r.requestMic!==m.mic_code||meta.mic_code!==m.mic_code||!["1week","1month"].includes(r.interval))throw Error("Period reference mismatch");
    const h=parseTwelveHistory(symbol,prior,now),record={version:1,symbol,interval:r.interval,provider:"Twelve Data",provenance:"CONNECTOR_PERIOD_CLOSE_PLUS_REFERENCE",mic:m.mic_code,retrievedAt:new Date(s.retrievedAt).toISOString(),rows:r.rows};
    const validated=extendedPeriodBands(record,h,expectedHomeEtfSession(now),now);
    if(!validated.confirmed.length)throw Error("Invalid or unmatched period closes");
    const old=stored[symbol]?.[r.interval];if(old&&(Date.parse(old.retrievedAt)>Date.parse(record.retrievedAt)||old.rows?.length>record.rows?.length)){results.push({id,status:"RETAINED_LONGER_OR_NEWER"});continue;}
    const next={...stored,[symbol]:{...obj(stored[symbol]),[r.interval]:record}};
    if(Buffer.byteLength(JSON.stringify({...c,higherPeriodHistory:next}))>6900000){results.push({id,status:"CACHE_LIMIT_RETAINED"});continue;}
    Object.assign(stored,next);results.push({id,status:"ACQUIRED"});
   }catch{results.push({id,status:"UNAVAILABLE"});}
  }
  if(!results.some(r=>["ACQUIRED","RETAINED_LONGER_OR_NEWER"].includes(r.status)))throw Error("No validated higher-period histories");
  return {payload:{...c,connectorSeedId:s.id,higherPeriodHistory:stored,higherPeriodReceipt:{asOf:new Date(s.retrievedAt).toISOString(),results}},results};
 }
 if(s.kind==="TWELVE_EQUITY_4H_CONNECTOR")throw Error("Intraday seed lane retired");
 if(s.kind==="MASSIVE_GROUPED_CONNECTOR"){
  const result=importBulkMarketSeed(c,s,now);
  if(s.compassRecords===undefined)return result;
  if(s.days.length!==1||!Array.isArray(s.compassRecords)||s.compassRecords.length<1||s.compassRecords.length>6)throw Error("Invalid compass repair batch");
  const p=marketInput(result.payload),seen=new Set<string>();
  for(const x of s.compassRecords){
   const row=obj(x),id=row.id as CompassId,spec=COMPASS_SPECS.find(v=>v.id===id);
   if(!spec||seen.has(id)||row.provider!==spec.provider||Object.keys(row).some(k=>!["id","provider","retrievedAt","payload"].includes(k))||Buffer.byteLength(JSON.stringify(row))>4096)throw Error("Invalid quote repair identity");
   seen.add(id);
   const acquired=new Date(row.retrievedAt);
   if(!Number.isFinite(+acquired)||+acquired>+now||+now-+acquired>24*3600000)throw Error("Invalid quote repair acquisition time");
   const record={provider:row.provider,retrievedAt:acquired.toISOString(),payload:row.payload};
   const q=parseCompassQuote(id,record,acquired),old=parseCompassQuote(id,p.compass[id],now);
   if(q.price===null||!["RECENT","LAST_SESSION"].includes(q.status)||!q.observedAt)throw Error("Unqualified quote repair");
   if(old.observedAt&&old.observedAt>=q.observedAt){result.results.push({id,status:"RETAINED_NEWER"});continue;}
   p.compass[id]=record;
   if(id==="SEMIS")p.quotes.SMH=record;
   // FX is allowed to age normally; acquisition time never masquerades as freshness.
   result.results.push({id,status:"ACQUIRED"});
  }
  const payload={...result.payload,entries:{...result.payload.entries,"market-pilot":cacheEntry(p,now,result.payload.entries["market-pilot"])}};
  if(Buffer.byteLength(JSON.stringify(payload))>7000000)throw Error("Quote repair exceeds cache bound");
  return {payload,results:result.results};
 }
 if(s.kind==="REPACK_EXISTING_PRIVATE_HISTORY"){
  if(c.version!==1||typeof s.id!=="string"||!/^connector-repack-[A-Za-z0-9-]{1,60}$/.test(s.id)||Object.keys(s).some(k=>!["kind","id","retrievedAt"].includes(k))||!Number.isFinite(Date.parse(s.retrievedAt))||Date.parse(s.retrievedAt)>+now)throw Error("Invalid maintenance seed");
  const r=repackPrivateMarketCache(c,now);
  // Preparation is derived, not source observations. Rebuild it in the same
  // fenced publish transaction; preserve the earlier receipt if rebuild fails.
  const {researchPacket:oldPacket,...working}=r.payload;
  const payload={...working,connectorSeedId:s.id,cacheMaintenance:{asOf:now.toISOString(),kind:s.kind,savedBytes:r.savedBytes,repacked:r.results.filter(x=>x.status==="REPACKED").length}};
  if(oldPacket)payload.researchPacket=oldPacket;
  return {payload,results:r.results};
 }
 if(c.version!==1||typeof s.id!=="string"||!/^connector-[A-Za-z0-9-]{1,80}$/.test(s.id)||!Array.isArray(s.records)||s.records.length<1||s.records.length>6||!Number.isFinite(Date.parse(s.retrievedAt))||Date.parse(s.retrievedAt)>+now)throw Error("Invalid market seed");
 const p=marketInput(c),seen=new Set<string>(),results:{id:string;status:string}[]=[];
 for(const x of s.records){
 const r=obj(x),m=obj(r.reference),symbol=r.symbol as typeof HISTORY[number];
 if(!HISTORY.includes(symbol)||seen.has(symbol))throw Error("Invalid seed identity");seen.add(symbol);
 try{
 if(m.symbol!==symbol||m.currency!=="USD"||m.instrument_type!==historyAssetType(symbol)||!["United States","US"].includes(m.country)||m.exchange_timezone!=="America/New_York"||!mics.has(m.mic_code)||r.requestMic!==m.mic_code||r.interval!=="1day"||typeof r.csv!=="string"||r.csv.length>300000)throw Error("Seed reference mismatch");
 const lines=r.csv.trim().split(/\r?\n/);
 if(lines.shift()!=="datetime;open;high;low;close;volume"||lines.length<30||lines.length>2505)throw Error("Invalid seed CSV");
 const values=lines.map((line:string)=>{const f=line.split(";");if(f.length!==6||f.some(v=>!v.trim()))throw Error("Invalid CSV row");return {datetime:f[0],open:f[1],high:f[2],low:f[3],close:f[4],volume:f[5]};});
 // Metadata is independently returned by symbol search, not invented from CSV.
 const next={provider:"Twelve Data",provenance:"CONNECTOR_CSV_PLUS_EXACT_REFERENCE",retrievedAt:new Date(s.retrievedAt).toISOString(),payload:{status:"ok",meta:{symbol:m.symbol,interval:r.interval,currency:m.currency,type:m.instrument_type,exchange_timezone:m.exchange_timezone,mic_code:m.mic_code},values}};
 const h=parseTwelveHistory(symbol,next,now);
 let old=null;try{old=parseTwelveHistory(symbol,p.history[symbol],now);}catch{}
 // Connector CSV lacks explicit adjustment-request evidence. Never replace a
 // parseable split-verified baseline with weaker provenance, even if its
 // date is newer. Native acquisition remains responsible for reconciliation.
 const priorRecord=obj(p.history[symbol]);
 if(old&&priorRecord.adjustmentRequested==="splits"&&["DIRECT_TIME_SERIES_EXPLICIT_ADJUST","VERIFIED_SPLIT_INCREMENTAL"].includes(priorRecord.provenance)){
  results.push({id:symbol,status:"RETAINED_VERIFIED_BASELINE"});continue;
 }
 if(old&&(old.asOf>h.asOf||old.asOf===h.asOf&&old.bars.length>=h.bars.length)){results.push({id:symbol,status:"RETAINED_NEWER"});continue;}
 if(old&&old.bars.length>h.bars.length){results.push({id:symbol,status:"RETAINED_LONGER_HISTORY"});continue;}
 next.payload.values=next.payload.values.filter(v=>v.datetime<=h.asOf).sort((a,b)=>a.datetime.localeCompare(b.datetime)).slice(-2500);
 // Pack before admission; never discard valid earlier history on a size failure.
 const prior=p.history[symbol];
 p.history[symbol]=packTwelveHistory(symbol,next,now);
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(candidate))>6900000){if(prior===undefined)delete p.history[symbol];else p.history[symbol]=prior;results.push({id:symbol,status:"CACHE_LIMIT_RETAINED"});continue;}
 results.push({id:symbol,status:"ACQUIRED"});
 }catch{results.push({id:symbol,status:"UNAVAILABLE"});}
 }
 if(!results.some(r=>["ACQUIRED","RETAINED_NEWER","RETAINED_VERIFIED_BASELINE","RETAINED_LONGER_HISTORY"].includes(r.status)))throw Error("No validated seed histories");
 const payload={...c,connectorSeedId:s.id,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])},marketReceipt:{status:"CONNECTOR_SEED",asOf:new Date(s.retrievedAt).toISOString(),attempts:0,results}};
 if(Buffer.byteLength(JSON.stringify(payload))>7000000)throw Error("Seed exceeds cache bound");
 return {payload,results};
}
