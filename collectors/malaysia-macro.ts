import {boundedText,OfficialSourceError,type Observation} from "./official-sources.ts";
const validDate=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const numeric=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const root="https://api.data.gov.my/data-catalogue";
// Official catalogue links (CC BY 4.0), not mirrors or third-party feeds.
export const MALAYSIA_CSV={fx:"https://storage.data.gov.my/finsector/exr/daily_1700.csv",cpi:"https://storage.dosm.gov.my/cpi/cpi_2d_inflation.csv",labour:"https://storage.dosm.gov.my/labour/lfs_month.csv"} as const;
const configs={
 fx:{dataset:"exchangerates_daily_1700",filter:"middle@rate_type",match:"rate_type",expected:"middle",specs:[["usd","MY_USDMYR_BNM","myr_per_usd"],["sgd","MY_SGDMYR_BNM","myr_per_sgd"]],source:"BNM 17:00 middle rate via data.gov.my"},
 cpi:{dataset:"cpi_headline_inflation",filter:"overall@division",match:"division",expected:"overall",specs:[["inflation_mom","MY_CPI_MOM","percent"],["inflation_yoy","MY_CPI_YOY","percent"]],source:"DOSM headline inflation via data.gov.my"},
 labour:{dataset:"lfs_month",filter:null,match:null,expected:null,specs:[["u_rate","MY_UNEMPLOYMENT","percent"],["p_rate","MY_LABOUR_PARTICIPATION","percent"],["lf_employed","MY_EMPLOYED","thousands"]],source:"DOSM monthly labour force statistics via data.gov.my"}
} as const;
export function parseMalaysiaMacro(kind:keyof typeof configs,raw:unknown,now:Date):Observation[]{
 const c=configs[kind];if(!Array.isArray(raw)||raw.length>15)throw Error("Invalid official Malaysia response");
 const seen=new Set<string>(),rows:Observation[]=[];
 for(const r of raw){if(!r||(c.match!==null&&r[c.match]!==c.expected)||!validDate(r.date)||Date.parse(r.date)>+now||seen.has(r.date))throw Error("Official Malaysia identity/date mismatch");seen.add(r.date);
 if(kind==="fx"&&Date.parse(r.date+"T09:00:00Z")>+now)continue;
 for(const [field,id,unit] of c.specs){const v=r[field];if(!numeric(v)||(kind==="fx"&&(v<=0||v>1000))||Math.abs(v)>(kind==="labour"&&unit==="thousands"?100000:1000))continue;
 rows.push({id,value:v,date:r.date,publishedAt:now.toISOString(),source:c.source,url:"https://data.gov.my/data-catalogue/"+c.dataset,unit,timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});}
 }
 if(!rows.length)throw Error("No official Malaysia observations");return rows;
}
// Catalogue CSVs contain flat, numeric fields. Reject unexpected quoting or column count instead of guessing alignment.
export function parseMalaysiaCsv(kind:keyof typeof configs,csv:string,now:Date):Observation[]{
 const c=configs[kind],lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(lines.length<2||lines.length>100000)throw Error("Invalid official CSV size");
 const cells=(line:string)=>line.split(",").map(x=>x.trim().replace(/^"([^"]*)"$/,"$1"));
 const header=cells(lines[0]),required=["date",...(c.match?[c.match]:[]),...c.specs.map(x=>x[0])];
 if(new Set(header).size!==header.length||required.some(k=>!header.includes(k)))throw Error("Official Malaysia CSV schema mismatch");
 const indices=Object.fromEntries(required.map(k=>[k,header.indexOf(k)])),matched:Record<string,unknown>[]=[];
 for(const line of lines.slice(1)){if(!line.trim())continue;const v=cells(line);if(v.length!==header.length)throw Error("Official CSV column mismatch");
 if(c.match&&v[indices[c.match]]!==c.expected)continue;
 const date=v[indices.date];if(!validDate(date)||Date.parse(date)>+now)throw Error("Official CSV date mismatch");
 const row:Record<string,unknown>={date};if(c.match)row[c.match]=c.expected;
 for(const [field] of c.specs){const n=v[indices[field]];row[field]=/^-?\d+(?:\.\d+)?$/.test(n)?Number(n):null;}
 matched.push(row);}
 const seen=new Set();for(const row of matched){if(seen.has(row.date))throw Error("Duplicate official CSV date");seen.add(row.date);}
 const rows=matched.sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,10);
 return parseMalaysiaMacro(kind,rows,now).map(x=>({...x,source:x.source+" · official catalogue CSV (CC BY 4.0)"}));
}
export async function fetchMalaysiaMacro(kind:keyof typeof configs,transport:typeof fetch,now:Date){
 // BNM's own catalogue now publishes this exact 17:00 dataset directly.
 // Preserve session and middle-rate identity; never substitute noon rates.
 if(kind==="fx"){
  const url="https://data.bnm.gov.my/dataset/exchangerates_daily_1700.csv";
  try{
   const rows=parseMalaysiaCsv(kind,await boundedText(new URL(url),transport,{accept:"text/csv,application/octet-stream"},8000000),now);
   return rows.map(r=>({...r,source:"Source: Bank Negara Malaysia · 17:00 middle rate. Data and information are subject to Terms of Use for BNM Datasets (https://data.bnm.gov.my/terms-of-use)",url:"https://data.bnm.gov.my/data-catalogue/exchangerates_daily_1700"}));
  }catch(e){if(e instanceof OfficialSourceError&&[401,403,429].includes(e.httpStatus??0))throw e;}
 }
 const c=configs[kind],u=new URL(root);for(const [k,v] of Object.entries({id:c.dataset,...(c.filter?{filter:c.filter}:{}),sort:"-date",limit:"10"}))u.searchParams.set(k,v);
 // The catalogue offers direct downloads independently of its query API.
 // Prefer the documented static file: retain only ten rows and bound download size.
 try{return parseMalaysiaCsv(kind,await boundedText(new URL(MALAYSIA_CSV[kind]),transport,{accept:"text/csv,application/octet-stream"},kind==="fx"?8000000:2000000),now);}
 catch(e){if(e instanceof OfficialSourceError&&[401,403,429].includes(e.httpStatus??0))throw e;}
 const raw=JSON.parse(await boundedText(u,transport,{accept:"application/json"},100000));
 // Both the legacy list and documented data envelope are accepted; the
 // exact date, category, units and value checks still run on every row.
 return parseMalaysiaMacro(kind,Array.isArray(raw)?raw:raw?.data,now);
}
