import {gzipSync,gunzipSync} from "node:zlib";
import {PILOT_ETFS,HISTORY_SYMBOLS,type HistorySymbol,type History,type DailyBar} from "./us-etf-history.ts";
import {expectedHomeEtfSession} from "../core/bluebelly-home-etf-history.ts";
import {scheduledUsEquityCloseHourET,usEquitySessionCalendarBasis} from "../core/bluebelly-us-equity-trading-calendar.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const num=(x:unknown)=>typeof x==="number"?x:typeof x==="string"&&x.trim()?Number(x):NaN;
const day=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
export function historyAssetType(symbol:HistorySymbol){
 return symbol==="TSM"?"American Depositary Receipt":["MAA","O","INVH","PLD"].includes(symbol)?"REIT":(PILOT_ETFS as readonly string[]).includes(symbol)||["NUKZ","IBB","BUG","XBI","VGIT","SGOV","SLV","MAGS","DIA","IGV","ARKK","EDV","GDX","GLDM","VGT","ZROZ","IEI"].includes(symbol)?"ETF":"Common Stock";
}
const mics=new Set(["ARCX","XNYS","XNAS","XNGS","XNMS","XNCM","XASE","BATS","CBOE","IEXG"]);
export function parseTwelveHistory(symbol:HistorySymbol,raw:unknown,now:Date):History{
 if(!(HISTORY_SYMBOLS as readonly string[]).includes(symbol)||!Number.isFinite(+now))throw Error("Invalid history identity");
 const r=obj(raw),p=obj(r.payload),m=obj(p.meta),retrieved=typeof r.retrievedAt==="string"?Date.parse(r.retrievedAt):NaN,expected=expectedHomeEtfSession(now);
 if(r.provider!=="Twelve Data"||!Number.isFinite(retrieved)||retrieved>+now||!expected||p.status!=="ok"||m.symbol!==symbol||m.interval!=="1day"||m.currency!=="USD"||m.type!==historyAssetType(symbol)||m.exchange_timezone!=="America/New_York"||!mics.has(String(m.mic_code)) )throw Error("History metadata unavailable or mismatched");
 const compressed=p.format==="PACKED_OHLC_GZIP_V2",packed=p.format==="PACKED_OHLC_V1"||compressed;
 if(p.format!==undefined&&!packed)throw Error("Unknown history encoding");
 let rows=packed?p.packedValues:p.values;
 if(compressed){
  if(p.values!==undefined||p.packedValues!==undefined||typeof p.compressedValues!=="string"||p.compressedValues.length>400000||!(/^[A-Za-z0-9+/]+={0,2}$/.test(p.compressedValues)))throw Error("Invalid compressed history");
  const bytes=Buffer.from(p.compressedValues,"base64");if(bytes.toString("base64")!==p.compressedValues)throw Error("Noncanonical history encoding");
  rows=JSON.parse(gunzipSync(bytes,{maxOutputLength:600000}).toString("utf8"));
 }else if(p.compressedValues!==undefined)throw Error("Unexpected compressed history");
 if(!Array.isArray(rows)||rows.length>5000||packed&&p.values!==undefined||!packed&&p.packedValues!==undefined)throw Error("Invalid history encoding");
 const byDay=new Map<string,DailyBar>();
 for(const row of rows){
 if(packed&&(!Array.isArray(row)||row.length<5||row.length>6||row.slice(1).some(v=>typeof v!=="number"||!Number.isFinite(v))))throw Error("Invalid packed candle");
 const v=packed?{datetime:row[0],open:row[1],high:row[2],low:row[3],close:row[4],volume:row[5]}:obj(row),d=v.datetime;
 if(!day(d)||Date.parse(d+"T00:00:00Z")>+now)throw Error("Invalid date");
 if(d>expected)continue;
 if(scheduledUsEquityCloseHourET(d)===null||byDay.has(d))throw Error("Unexpected or duplicate session");
 const close=num(v.close),open=num(v.open),high=num(v.high),low=num(v.low),volume=num(v.volume);
 if(![close,open,high,low].every(Number.isFinite)||Math.min(close,open,high,low)<=0||low>Math.min(open,close)||high<Math.max(open,close))throw Error("Invalid OHLC");
 const b:DailyBar={time:Date.parse(d+"T00:00:00Z")/1000,close,open,high,low};
 if(Number.isFinite(volume)&&volume>=0)b.volume=volume;
 byDay.set(d,b);
 }
 const bars=[...byDay.values()].sort((a,b)=>a.time-b.time);if(!bars.length)throw Error("No completed history");
 const asOf=new Date(bars.at(-1)!.time*1000).toISOString().slice(0,10),recent:string[]=[];let calendar=true;
 for(let t=Date.parse(expected+"T00:00:00Z");recent.length<6;t-=86400000){const d=new Date(t).toISOString().slice(0,10);if(usEquitySessionCalendarBasis(d)!=="OFFICIAL_NYSE_2026_2028"){calendar=false;break;}if(scheduledUsEquityCloseHourET(d)!==null)recent.push(d);}
 const missingRecentSessions=recent.filter(d=>!byDay.has(d));
 return {symbol,source:"twelve-data",sourceUrl:"https://twelvedata.com/docs#time-series",basis:"provider_close_unverified",retrievedAt:new Date(retrieved).toISOString(),expectedSession:expected,asOf,status:!calendar?"UNVERIFIED_CALENDAR":asOf!==expected?"STALE":missingRecentSessions.length?"GAPPED":"CURRENT",missingRecentSessions,bars};
}
export async function fetchTwelveHistory(symbol:HistorySymbol,key:string,transport:typeof fetch,outputsize=1500,clock=()=>new Date(),mic?:string){
 if(!(HISTORY_SYMBOLS as readonly string[]).includes(symbol)||!key.trim()||!Number.isInteger(outputsize)||outputsize<30||outputsize>5000)throw Error("Invalid history request");
 const url=new URL("https://api.twelvedata.com/time_series");url.searchParams.set("symbol",symbol);url.searchParams.set("country","US");url.searchParams.set("interval","1day");url.searchParams.set("outputsize",String(outputsize));url.searchParams.set("prepost","false");url.searchParams.set("adjust","splits");if(mic!==undefined){if(!mics.has(mic))throw Error("Invalid history MIC");url.searchParams.set("mic_code",mic);}
 let res:Response;try{res=await transport(url,{headers:{Authorization:"apikey "+key,accept:"application/json"},signal:AbortSignal.timeout(12000),redirect:"error"});}catch{throw Error("History transport unavailable");}
 if(!res.ok)throw Error("History provider unavailable");
 const reader=res.body?.getReader();if(!reader)throw Error("Missing body");
 let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>2000000)throw Error("History body exceeds limit");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 let payload:unknown;try{payload=JSON.parse(body);}catch{throw Error("Invalid history response");}
 const now=clock(),record={provider:"Twelve Data",retrievedAt:now.toISOString(),depthRequested:outputsize,adjustmentRequested:"splits",provenance:"DIRECT_TIME_SERIES_EXPLICIT_ADJUST",payload};parseTwelveHistory(symbol,record,now);return record;
}

/** Canonical private-cache encoding. Preserve capture time, validated identity,
 * connector provenance and the numeric OHLC used by the existing analytics.
 * No compression of prices, no new observations, no expansion of public access. */
export function packTwelveHistory(symbol:HistorySymbol,raw:unknown,now:Date){
 const h=parseTwelveHistory(symbol,raw,now),r=obj(raw),m=obj(obj(r.payload).meta);
 // Preserve deeper authorized core histories; never discard the warmup we acquired.
 const packedValues=h.bars.slice(-2500).map(b=>[new Date(b.time*1000).toISOString().slice(0,10),b.open!,b.high!,b.low!,b.close,...(b.volume===undefined?[]:[b.volume])]);
 const plain=JSON.stringify(packedValues),compressedValues=gzipSync(plain,{level:9}).toString("base64");
 const encoding=compressedValues.length+64<plain.length?{format:"PACKED_OHLC_GZIP_V2",compressedValues}:{format:"PACKED_OHLC_V1",packedValues};
 const depthRequested=Number.isInteger(r.depthRequested)&&Number(r.depthRequested)>=30&&Number(r.depthRequested)<=5000?Number(r.depthRequested):undefined;
 return {provider:"Twelve Data",...(["DIRECT_TIME_SERIES_EXPLICIT_ADJUST","VERIFIED_SPLIT_INCREMENTAL"].includes(String(r.provenance))&&r.adjustmentRequested==="splits"?{provenance:r.provenance,adjustmentRequested:r.adjustmentRequested}:r.provenance==="CONNECTOR_CSV_PLUS_EXACT_REFERENCE"?{provenance:r.provenance}:{}),...(typeof r.fullReconciledAt==="string"&&Number.isFinite(Date.parse(r.fullReconciledAt))&&Date.parse(r.fullReconciledAt)<=Date.parse(h.retrievedAt)?{fullReconciledAt:r.fullReconciledAt}:{}),...(r.reconciliationRequired===true?{reconciliationRequired:true}:{}),...(depthRequested===undefined?{}:{depthRequested}),retrievedAt:h.retrievedAt,payload:{status:"ok",meta:{symbol,interval:"1day",currency:"USD",type:m.type,exchange_timezone:m.exchange_timezone,mic_code:m.mic_code},...encoding}};
}

/** One explicitly authorized weekly request. Private close-only context, never
 * a native daily or frozen-study input. The caller verifies daily overlap. */
export async function fetchTwelveWeeklyClose(symbol:HistorySymbol,key:string,mic:string,transport:typeof fetch,clock=()=>new Date()){
 if(!(HISTORY_SYMBOLS as readonly string[]).includes(symbol)||!key.trim()||!mics.has(mic))throw Error("Invalid weekly request");
 const now=clock(),session=expectedHomeEtfSession(now);if(!session)throw Error("No completed session");
 const week=new Date(session+"T00:00:00Z");week.setUTCDate(week.getUTCDate()-((week.getUTCDay()+6)%7));const current=week.toISOString().slice(0,10);
 const url=new URL("https://api.twelvedata.com/time_series");for(const [k,v] of Object.entries({symbol,country:"US",mic_code:mic,interval:"1week",outputsize:"1005",prepost:"false",adjust:"splits"}))url.searchParams.set(k,v);
 const res=await transport(url,{headers:{Authorization:"apikey "+key,accept:"application/json"},signal:AbortSignal.timeout(12000),redirect:"error"});
 if(!res.ok)throw Error("Weekly provider unavailable");const reader=res.body?.getReader();if(!reader)throw Error("Missing weekly body");
 const decoder=new TextDecoder();let bytes=0,body="";try{while(true){const c=await reader.read();if(c.done)break;bytes+=c.value.byteLength;if(bytes>2000000)throw Error("Weekly response exceeds limit");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 const payload=obj(JSON.parse(body)),m=obj(payload.meta);
 if(payload.status!=="ok"||m.symbol!==symbol||m.interval!=="1week"||m.currency!=="USD"||m.type!==historyAssetType(symbol)||m.exchange_timezone!=="America/New_York"||m.mic_code!==mic||!Array.isArray(payload.values)||payload.values.length>1005)throw Error("Weekly metadata mismatch");
 const rows:[string,number][]=[];
 for(const v of payload.values){const r=obj(v),d=r.datetime,close=num(r.close);if(!day(d)||new Date(d+"T00:00:00Z").getUTCDay()!==1||!Number.isFinite(close)||close<=0||d>current)throw Error("Invalid weekly candle");if(d<current)rows.push([d,close]);}
 rows.sort((a,b)=>a[0].localeCompare(b[0]));if(rows.length<20)throw Error("Insufficient weekly closes");
 return {version:1,symbol,interval:"1week",provider:"Twelve Data",provenance:"DIRECT_WEEKLY_EXPLICIT_ADJUST",adjustmentRequested:"splits",mic,retrievedAt:clock().toISOString(),rows};
}
