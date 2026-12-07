import {boundedText,OfficialSourceError,type Observation} from "./official-sources.ts";
// DOSM's published catalogue schema, CC BY 4.0. Monthly reference periods,
// current vintage; source retrieval time is NOT original release time.
export const MY_CYCLE={
 mei:{dataset:"economic_indicators",url:"https://storage.dosm.gov.my/mei/mei.csv"},
 ipi:{dataset:"ipi",url:"https://storage.dosm.gov.my/ipi/ipi.csv"}
} as const;
type Kind=keyof typeof MY_CYCLE;
const day=(s:string)=>/^\d{4}-\d{2}-01$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
export const MY_CYCLE_SPECS=[
 ["MY_LEADING_YOY","Malaysia leading index YoY","percent","monthly"],
 ["MY_COINCIDENT_YOY","Malaysia coincident index YoY","percent","monthly"],
 ["MY_LEADING_DIFFUSION","Malaysia leading diffusion","index","monthly"],
 ["MY_COINCIDENT_DIFFUSION","Malaysia coincident diffusion","index","monthly"],
 ["MY_IPI_YOY","Malaysia industrial production YoY","percent","monthly"],
 ["MY_IPI_MOM_SA","Malaysia industrial production MoM · SA","percent","monthly"]
] as const;
export function parseMyCycle(kind:Kind,csv:string,now:Date):Observation[]{
 const lines=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(lines.length<2||lines.length>20000)throw Error("DOSM cycle CSV length");
 const cells=(s:string)=>s.split(",").map(v=>v.trim().replace(/^"([^"]*)"$/,"$1"));
 const h=cells(lines[0]),required=kind==="mei"?["date","leading","coincident","leading_diffusion","coincident_diffusion"]:["date","series","index","index_sa"];
 if(new Set(h).size!==h.length||required.some(k=>!h.includes(k)))throw Error("DOSM cycle schema");
 const out:Observation[]=[],seen=new Set<string>(),monthly=new Map<string,Record<string,number|null>>();
 const add=(id:string,date:string,value:number)=>{const spec=MY_CYCLE_SPECS.find(s=>s[0]===id);if(spec&&Number.isFinite(value)&&Math.abs(value)<1000)out.push({id,date,value:Math.round(value*10000)/10000,unit:spec[2],source:"DOSM "+MY_CYCLE[kind].dataset+" · current vintage (CC BY 4.0)",url:"https://open.dosm.gov.my/data-catalogue/"+MY_CYCLE[kind].dataset,publishedAt:now.toISOString(),timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});};
 for(const line of lines.slice(1)){if(!line.trim())continue;const v=cells(line);if(v.length!==h.length)throw Error("DOSM cycle columns");
 const raw=Object.fromEntries(h.map((k,i)=>[k,v[i]])),date=raw.date;
 if(!day(date)||Date.parse(date)>+now)throw Error("DOSM cycle date");
 const key=date+"|"+(kind==="ipi"?raw.series:"mei");
 if(seen.has(key))throw Error("DOSM duplicate period");seen.add(key);
 const n=(k:string)=>/^[-+]?\d+(?:\.\d+)?$/.test(raw[k]??"")?Number(raw[k]):null;
 if(kind==="mei")monthly.set(date,Object.fromEntries(required.slice(1).map(k=>[k,n(k)])));
 else if(raw.series==="growth_yoy"){const x=n("index");if(x!==null)add("MY_IPI_YOY",date,x);}
 else if(raw.series==="growth_mom"){const x=n("index_sa");if(x!==null)add("MY_IPI_MOM_SA",date,x);}
 }
 if(kind==="mei")for(const [date,r] of monthly){
 const d=new Date(date+"T00:00:00Z");d.setUTCFullYear(d.getUTCFullYear()-1);const p=monthly.get(d.toISOString().slice(0,10));
 for(const k of ["leading","coincident"]){const a=r[k],b=p?.[k];if(a!=null&&b!=null&&a>0&&b>0)add(k==="leading"?"MY_LEADING_YOY":"MY_COINCIDENT_YOY",date,100*(a/b-1));}
 for(const k of ["leading_diffusion","coincident_diffusion"]){const a=r[k];if(a!=null&&a>=0&&a<=100)add(k==="leading_diffusion"?"MY_LEADING_DIFFUSION":"MY_COINCIDENT_DIFFUSION",date,a);}
 }
 if(!out.length)throw Error("No DOSM observations");
 // Bounded rolling diagnostic cache, not a point-in-time historical archive.
 return MY_CYCLE_SPECS.flatMap(s=>out.filter(r=>r.id===s[0]).sort((a,b)=>a.date.localeCompare(b.date)).slice(-24));
}
export async function fetchMyCycle(kind:Kind,transport:typeof fetch,now:Date){
 return parseMyCycle(kind,await boundedText(new URL(MY_CYCLE[kind].url),transport,{accept:"text/csv,application/octet-stream"},2000000),now);
}
