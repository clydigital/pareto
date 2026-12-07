import {boundedText,type Observation} from "./official-sources.ts";
// EIA published weekly stock series; API observations are current vintage,
// not first prints. This fallback does not substitute for flow/balance data.
export const EIA_STOCKS={
 WCESTUS1:"EIA_CRUDE_STOCKS",WCSSTUS1:"EIA_SPR",
 WGTSTUS1:"EIA_GASOLINE_STOCKS",WDISTUS1:"EIA_DISTILLATE_STOCKS"
} as const;
export const EIA_STOCK_API="https://api.eia.gov/v2/petroleum/stoc/wstk/data/";
export function parseEiaStocks(p:any,now:Date):Observation[]{
 const data=p?.response?.data;
 if(p?.error||!Array.isArray(data)||!data.length||data.length>100)throw Error("EIA stock API envelope mismatch");
 const out:Observation[]=[],seen=new Set<string>();
 for(const r of data){
  const id=EIA_STOCKS[r?.series as keyof typeof EIA_STOCKS],day=r?.period,raw=r?.value;
  if(!id||typeof day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day+"T00:00:00Z").toISOString().slice(0,10)!==day||Date.parse(day)>+now||new Date(day+"T00:00:00Z").getUTCDay()!==5||!["MBBL","Thousand Barrels","thousand barrels"].includes(r.units))throw Error("EIA stock identity/date/unit mismatch");
  const key=id+"|"+day;if(seen.has(key))throw Error("Duplicate EIA stock week");seen.add(key);
  if(raw===null||raw==="")continue;
  if(!(typeof raw==="number"||typeof raw==="string"&&/^\d+(?:\.\d+)?$/.test(raw))||!Number.isFinite(Number(raw))||Number(raw)<0||Number(raw)>10000000)throw Error("Invalid EIA stock value");
  out.push({id,date:day,value:Number(raw)/1000,unit:"million_barrels",source:"EIA API v2 weekly stocks · current vintage",url:"https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET&s="+r.series+"&f=W",publishedAt:now.toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});
 }
 if(!out.length)throw Error("No EIA stock observations");
 // Use exact published thousand-barrel levels, not rounded overview values.
 const crude=out.filter(r=>r.id==="EIA_CRUDE_STOCKS").sort((a,b)=>a.date.localeCompare(b.date));
 for(let i=1;i<crude.length;i++){const a=crude[i-1],b=crude[i];if(Date.parse(b.date)-Date.parse(a.date)===7*86400000)out.push({...b,id:"EIA_CRUDE_STOCK_CHANGE",value:Math.round((b.value-a.value)*1000)/1000,source:"EIA API v2 · derived change from consecutive weekly commercial stock levels (current vintage)"});}
 return out;
}
export async function fetchEiaStocks(transport:typeof fetch,now:Date,key:string){
 if(!key.trim())throw Error("EIA key required");
 const u=new URL(EIA_STOCK_API);u.searchParams.set("api_key",key.trim());u.searchParams.set("frequency","weekly");u.searchParams.set("data[0]","value");
 for(const s of Object.keys(EIA_STOCKS))u.searchParams.append("facets[series][]",s);
 u.searchParams.set("start",new Date(+now-70*86400000).toISOString().slice(0,10));
 u.searchParams.set("sort[0][column]","period");u.searchParams.set("sort[0][direction]","desc");u.searchParams.set("length","100");
 return parseEiaStocks(JSON.parse(await boundedText(u,transport,{accept:"application/json"},400000)),now);
}
