import {importOfficialMacroSeed} from "./official-macro-seed.ts";
import {importFourHourSeed} from "./four-hour-seed.ts";
import {repackPrivateMarketCache} from "./private-cache-repack.ts";
import {importBulkMarketSeed} from "../collectors/massive-bulk-market.ts";
import {HISTORY,marketInput} from "./hosted-market-pilot.ts";
import {parseTwelveHistory,packTwelveHistory,historyAssetType} from "../collectors/twelve-data-history.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
export function importMarketSeed(cache:unknown,raw:unknown,now:Date){
 const c=obj(cache),s=obj(raw);
 if(s.kind==="OFFICIAL_MACRO_CONNECTOR")return importOfficialMacroSeed(c,s,now);
 if(s.kind==="TWELVE_EQUITY_4H_CONNECTOR")return importFourHourSeed(c,s,now);
 if(s.kind==="MASSIVE_GROUPED_CONNECTOR")return importBulkMarketSeed(c,s,now);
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
 if(old&&(old.asOf>h.asOf||old.asOf===h.asOf&&old.bars.length>=h.bars.length)){results.push({id:symbol,status:"RETAINED_NEWER"});continue;}
 next.payload.values=next.payload.values.filter(v=>v.datetime<=h.asOf).sort((a,b)=>a.datetime.localeCompare(b.datetime)).slice(-2500);
 // Pack before admission; never discard valid earlier history on a size failure.
 const prior=p.history[symbol];
 p.history[symbol]=packTwelveHistory(symbol,next,now);
 const candidate={...c,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])}};
 if(Buffer.byteLength(JSON.stringify(candidate))>2570000){if(prior===undefined)delete p.history[symbol];else p.history[symbol]=prior;results.push({id:symbol,status:"CACHE_LIMIT_RETAINED"});continue;}
 results.push({id:symbol,status:"ACQUIRED"});
 }catch{results.push({id:symbol,status:"UNAVAILABLE"});}
 }
 if(!results.some(r=>r.status==="ACQUIRED"||r.status==="RETAINED_NEWER"))throw Error("No validated seed histories");
 const payload={...c,connectorSeedId:s.id,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])},marketReceipt:{status:"CONNECTOR_SEED",asOf:new Date(s.retrievedAt).toISOString(),attempts:0,results}};
 if(Buffer.byteLength(JSON.stringify(payload))>2600000)throw Error("Seed exceeds cache bound");
 return {payload,results};
}
