import {readFourHour,packFourHour} from "../collectors/four-hour.ts";
import {cacheEntry} from "../collectors/official-sources.ts";
import {FOUR_H_CORE,marketInput} from "./hosted-market-pilot.ts";
const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const formatter=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
function localString(t:number){const p=Object.fromEntries(formatter.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return p.year+"-"+p.month+"-"+p.day+" "+p.hour+":"+p.minute+":"+p.second;}
// Only documented default exchange-local US regular-session bar opens.
// Reject ambiguous local clocks and other markets rather than guess timezone.
export function nyRegularOpenToUtc(s:string){
 if(!/^\d{4}-\d{2}-\d{2} (09:30:00|13:30:00)$/.test(s))throw Error("Unexpected local session open");
 const naive=Date.parse(s.replace(" ","T")+"Z");
 const matches=[4,5].map(h=>naive+h*3600000).filter(t=>Number.isFinite(t)&&localString(t)===s);
 if(matches.length!==1)throw Error("Invalid exchange time");
 return new Date(matches[0]).toISOString().slice(0,19).replace("T"," ");
}
export function importFourHourSeed(cache:unknown,raw:unknown,now:Date){
 const c=obj(cache),s=obj(raw),capture=Date.parse(s.retrievedAt);
 if(c.version!==1||s.kind!=="TWELVE_EQUITY_4H_CONNECTOR"||typeof s.id!=="string"||!/^connector-[A-Za-z0-9-]{1,80}$/.test(s.id)||!Number.isFinite(capture)||capture>+now||!Array.isArray(s.records)||s.records.length<1||s.records.length>3)throw Error("Invalid equity 4H seed");
 const p=marketInput(c),results:{id:string;status:string}[]=[],seen=new Set<string>();
 for(const rawRecord of s.records){
 const r=obj(rawRecord),m=obj(r.reference),symbol=r.symbol;
 if(typeof symbol!=="string"||!(FOUR_H_CORE as readonly string[]).includes(symbol)||symbol.includes("/")||seen.has(symbol))throw Error("Unregistered equity 4H identity");seen.add(symbol);
 try{
 if(m.symbol!==symbol||m.currency!=="USD"||m.instrument_type!=="ETF"||m.exchange_timezone!=="America/New_York"||!["US","United States"].includes(m.country)||!["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","BATS","CBOE"].includes(m.mic_code)||r.requestMic!==m.mic_code||r.interval!=="4h"||r.prepost!==false||r.timestampBasis!=="EXCHANGE_LOCAL_DEFAULT"||typeof r.csv!=="string"||r.csv.length>180000)throw Error("4H reference mismatch");
 const lines=r.csv.trim().split(/\r?\n/);
 if(lines.shift()!=="datetime;open;high;low;close;volume"||lines.length<100||lines.length>1100)throw Error("Invalid 4H CSV");
 const values=lines.map((line:string)=>{
 const f=line.split(";");if(f.length!==6||f.some(x=>!x.trim()))throw Error("Invalid 4H row");
 const [open,high,low,close,volume]=f.slice(1).map(Number);
 if(![open,high,low,close,volume].every(Number.isFinite)||Math.min(open,high,low,close)<=0||low>Math.min(open,close)||high<Math.max(open,close)||volume<0)throw Error("Invalid OHLCV");
 return {datetime:nyRegularOpenToUtc(f[0]),close:f[4]};
 });
 const next={provider:"Twelve Data",requestTimezone:"UTC",retrievedAt:new Date(capture).toISOString(),provenance:"CONNECTOR_CSV_EXCHANGE_LOCAL_CONVERTED",originalTimezone:"America/New_York",payload:{status:"ok",meta:{symbol,interval:"4h",timezone:"UTC",currency:"USD",exchange_timezone:m.exchange_timezone,mic_code:m.mic_code},values}};
 const h=readFourHour(symbol,next,now),old=readFourHour(symbol,p.fourHour[symbol],now);
 if(h.status!=="INDICATIVE"||h.gapCount!==0||h.sampleCount<100)throw Error("4H not current or has recent gaps");
 if(old.asOf&&h.asOf&&old.asOf>h.asOf||old.asOf===h.asOf&&old.sampleCount>=h.sampleCount){results.push({id:symbol,status:"RETAINED_NEWER"});continue;}
 const prior=p.fourHour[symbol];p.fourHour[symbol]=packFourHour(symbol,next,now);
 if(Buffer.byteLength(JSON.stringify({...c,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])}}))>4900000){if(prior===undefined)delete p.fourHour[symbol];else p.fourHour[symbol]=prior;results.push({id:symbol,status:"CACHE_LIMIT_RETAINED"});continue;}
 results.push({id:symbol,status:"ACQUIRED"});
 }catch{results.push({id:symbol,status:"UNAVAILABLE"});}
 }
 if(!results.some(r=>["ACQUIRED","RETAINED_NEWER"].includes(r.status)))throw Error("No validated 4H seeds");
 const payload={...c,connectorSeedId:s.id,entries:{...c.entries,"market-pilot":cacheEntry(p,now,c.entries?.["market-pilot"])},marketReceipt:{status:"CONNECTOR_SEED",asOf:new Date(capture).toISOString(),attempts:0,results}};
 if(Buffer.byteLength(JSON.stringify(payload))>5000000)throw Error("Seed exceeds bound");
 return {payload,results};
}
