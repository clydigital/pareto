import type {CacheEntry,Observation} from "./official-sources.ts";
const FORMAT="OBSERVATION_COLUMNS_V1";
const fields=["id","unit","source","url","publishedAt","timeBasis"] as const;
const keys=[...fields,"date","value"];
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const validDate=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
function validMeta(x:unknown):x is Pick<Observation,typeof fields[number]>{
 return obj(x)&&fields.every(k=>typeof x[k]==="string"&&(x[k] as string).length>0&&(x[k] as string).length<=2048)&&x.timeBasis==="OBSERVED_BY_NOT_RELEASE_TIME"&&Number.isFinite(Date.parse(x.publishedAt as string));
}
// Only the exact eight-field official observation contract is eligible.
// Never truncate values, group different source clocks or rewrite hashes.
export function packObservationValue(value:unknown):unknown{
 if(!Array.isArray(value)||value.length<8||value.length>500||!validMeta(value[0]))return value;
 const first=value[0],meta=Object.fromEntries(fields.map(k=>[k,first[k]]));
 if(value.some(r=>!obj(r)||Object.keys(r).length!==keys.length||!keys.every(k=>Object.hasOwn(r,k))||fields.some(k=>r[k]!==first[k])||!validDate(r.date)||typeof r.value!=="number"||!Number.isFinite(r.value)))return value;
 const packed={format:FORMAT,meta,rows:value.map(r=>[r.date,r.value])};
 return JSON.stringify(packed).length<JSON.stringify(value).length?packed:value;
}
export function unpackObservationValue(value:unknown):unknown{
 if(!obj(value)||value.format!==FORMAT)return value;
 const {meta,rows}=value;
 if(!validMeta(meta)||Object.keys(meta).length!==fields.length||!Array.isArray(rows)||rows.length<1||rows.length>500||rows.some(r=>!Array.isArray(r)||r.length!==2||!validDate(r[0])||typeof r[1]!=="number"||!Number.isFinite(r[1])))return null;
 return rows.map(([date,v])=>({id:meta.id,value:v,date,publishedAt:meta.publishedAt,source:meta.source,url:meta.url,unit:meta.unit,timeBasis:meta.timeBasis}));
}
export function packObservationEntry(entry:CacheEntry):CacheEntry{
 const value=packObservationValue(entry.value);
 return value===entry.value?entry:{...entry,value};
}
export function compactOfficialObservations(cache:any){
 if(cache?.version!==1||!obj(cache.entries))return {payload:cache,savedBytes:0,results:[] as {id:string;status:string}[]};
 const entries={...cache.entries},results:{id:string;status:string}[]=[];
 for(const [id,e] of Object.entries(entries)){
  if(!obj(e)||typeof e.hash!=="string"||typeof e.checkedAt!=="string"||typeof e.changedAt!=="string")continue;
  const packed=packObservationEntry(e as CacheEntry);
  if(packed!==e){entries[id]=packed;results.push({id,status:"REPACKED"});}
 }
 const payload={...cache,entries},savedBytes=Buffer.byteLength(JSON.stringify(cache))-Buffer.byteLength(JSON.stringify(payload));
 return savedBytes>0?{payload,savedBytes,results}:{payload:cache,savedBytes:0,results:[]};
}
