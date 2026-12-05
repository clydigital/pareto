import {boundedText,type Observation} from "./official-sources.ts";
const validDate=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
const numeric=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x);
const root="https://api.data.gov.my/data-catalogue";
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
export async function fetchMalaysiaMacro(kind:keyof typeof configs,transport:typeof fetch,now:Date){
 const c=configs[kind],u=new URL(root);for(const [k,v] of Object.entries({id:c.dataset,...(c.filter?{filter:c.filter}:{}),sort:"-date",limit:"10"}))u.searchParams.set(k,v);
 return parseMalaysiaMacro(kind,JSON.parse(await boundedText(u,transport,{accept:"application/json"},100000)),now);
}
