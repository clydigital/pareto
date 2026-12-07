import {boundedText,type Observation} from "./official-sources.ts";
// BLS exact seasonally adjusted series used by the existing FRED metrics.
// A missing comparator (including October 2025) stays missing.
export const BLS_DIRECT={
 CUSR0000SA0:[["US_CPI_MOM","percent",1,"pct"],["US_CPI_YOY","percent",12,"pct"]],
 CUSR0000SA0L1E:[["US_CORE_CPI_MOM","percent",1,"pct"],["US_CORE_CPI_YOY","percent",12,"pct"]],
 CES0000000001:[["US_PAYROLLS","thousands",1,"diff"]],
 LNS14000000:[["US_UNEMPLOYMENT","percent",0,"level"]],
 WPSFD4:[["US_PPI_MOM","percent",1,"pct"]]
} as const;
type Series=keyof typeof BLS_DIRECT;
export function parseBlsDirect(id:Series,p:any,now:Date):Observation[]{
 const series=p?.Results?.series;
 if(p?.status!=="REQUEST_SUCCEEDED"||!Array.isArray(series)||series.length!==1||series[0].seriesID!==id||!Array.isArray(series[0].data)||series[0].data.length>60)throw Error("BLS identity/envelope mismatch");
 const values=new Map<number,number|null>();
 for(const r of series[0].data){
  if(r?.period==="M13")continue;
  if(typeof r?.year!=="string"||!/^20\d\d$/.test(r.year)||typeof r.period!=="string"||!/^M(0[1-9]|1[0-2])$/.test(r.period))throw Error("Invalid BLS period");
  const k=+r.year*12+Number(r.period.slice(1))-1,ref=new Date(Date.UTC(+r.year,Number(r.period.slice(1))-1,1));
  if(+ref>+now||values.has(k))throw Error("Duplicate or future BLS period");
  if(r.value==="-"){values.set(k,null);continue;}
  if(typeof r.value!=="string"||!/^[-+]?\d+(?:\.\d+)?$/.test(r.value)||!Number.isFinite(Number(r.value)))throw Error("Invalid BLS observation");
  values.set(k,Number(r.value));
 }
 const out:Observation[]=[];
 for(const [k,v] of values){if(v===null)continue;for(const [metric,unit,offset,method] of BLS_DIRECT[id]){
  const prior=values.get(k-offset);
  if(method!=="level"&&(prior==null||method==="pct"&&prior<=0))continue;
  const value=method==="level"?v:method==="diff"?v-prior!:100*(v/prior!-1);
  if(!Number.isFinite(value))continue;
  out.push({id:metric,unit,value:Math.round(value*10000)/10000,date:new Date(Date.UTC(Math.floor(k/12),k%12,1)).toISOString().slice(0,10),publishedAt:now.toISOString(),source:"BLS "+id+" · current-vintage observation",url:"https://data.bls.gov/timeseries/"+id,timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});
 }}
 if(!out.length)throw Error("No exact BLS observations");return out.sort((a,b)=>a.date.localeCompare(b.date));
}
export async function fetchBlsDirect(id:Series,transport:typeof fetch,now:Date,key?:string){
 if(key?.trim()){
  const payload=JSON.stringify({seriesid:[id],startyear:String(now.getUTCFullYear()-2),endyear:String(now.getUTCFullYear()),registrationkey:key.trim()});
  return parseBlsDirect(id,JSON.parse(await boundedText(new URL("https://api.bls.gov/publicAPI/v2/timeseries/data/"),transport,{accept:"application/json","Content-Type":"application/json"},150000,payload)),now);
 }
 return parseBlsDirect(id,JSON.parse(await boundedText(new URL("https://api.bls.gov/publicAPI/v2/timeseries/data/"+id),transport,{accept:"application/json"},150000)),now);
}
