// Manual no-write diagnostic. Never prints raw observations, credentials, or content.
import {boundedText,officialFailure} from "../collectors/official-sources.ts";
import {csvRows,parseJodi,parseImfGold} from "../collectors/official-extensions.ts";
import {parseEcbXml,expectedEcbReference} from "../collectors/ecb-reference-fx.ts";
const now=new Date(),year=now.getUTCFullYear();
const report=(id:string,result:unknown)=>console.log("PUBLIC_SOURCE_PROBE "+JSON.stringify({id,checkedAt:now.toISOString(),result}));
const safe=(e:unknown,allowed:string[])=>e instanceof Error&&allowed.includes(e.message)?e.message:officialFailure(e);
const count=(a:string[][],idx:number,values:string[])=>Object.fromEntries(values.map(v=>[v,a.filter(r=>r[idx]===v).length]));
async function jodi(){
 let raw:string;
 const root="https://www.jodidata.org/_resources/files/downloads/oil-data/annual-csv/primary/";
 try{raw=await boundedText(new URL(root+"primaryyear"+year+".csv"),fetch,{accept:"text/csv, application/octet-stream, */*"},24000000,undefined,30000);}
 catch(e){if(officialFailure(e)!=="HTTP_404"){report("JODI",{status:"FETCH_FAILED",failure:officialFailure(e)});return;}try{raw=await boundedText(new URL(root+year+".csv"),fetch,{accept:"text/csv, application/octet-stream, */*"},24000000,undefined,30000);}catch(e){report("JODI",{status:"FETCH_FAILED",failure:officialFailure(e)});return;}}
 const diagnostic:any={bytes:Buffer.byteLength(raw),html:/^\s*<(?:!doctype|html)/i.test(raw)};
 try{const rows=csvRows(raw.replace(/^\uFEFF/,""),500000),header=(rows.shift()??[]).map(v=>v.trim().toUpperCase()),keys=["REF_AREA","TIME_PERIOD","ENERGY_PRODUCT","FLOW_BREAKDOWN","UNIT_MEASURE","OBS_VALUE","ASSESSMENT_CODE"];diagnostic.rows=rows.length;diagnostic.columns=header.length;diagnostic.missingColumns=keys.filter(k=>!header.includes(k));diagnostic.products=count(rows,header.indexOf("ENERGY_PRODUCT"),["CRUDEOIL","TOTCRUDE"]);diagnostic.units=count(rows,header.indexOf("UNIT_MEASURE"),["KBD","KBBL"]);diagnostic.monthFormats={iso:rows.filter(r=>/^\d{4}-\d{2}$/.test(r[header.indexOf("TIME_PERIOD")]??"")).length,sdmx:rows.filter(r=>/^\d{4}-M\d{2}$/.test(r[header.indexOf("TIME_PERIOD")]??"")).length};}
 catch(e){diagnostic.scanFailure=safe(e,["CSV row bound","Incomplete CSV"]);}
 try{const r=parseJodi(raw,now);report("JODI",{status:"PARSED",asOf:r.asOf,rows:r.rows.length,...diagnostic});}
 catch(e){report("JODI",{status:"PARSE_FAILED",failure:safe(e,["CSV row bound","Incomplete CSV","Invalid JODI header","Duplicate JODI series","No JODI observations"]),...diagnostic});}
}
async function ecb(){
 const expected=expectedEcbReference(now);
 try{const raw=await boundedText(new URL("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml"),fetch,{accept:"application/xml,text/xml"},1000000);const points=parseEcbXml(raw,expected);report("ECB_90D",{status:"PARSED",expected,asOf:points.at(-1)?.date,count:points.length});}
 catch(e){report("ECB_90D",{status:"FAILED",failure:safe(e,["Unexpected ECB XML","Invalid ECB XML date","Invalid ECB XML rate","Unexpected ECB fixing day","Empty ECB XML"])});}
}
async function imf(){
 try{const u=new URL("https://api.imf.org/external/sdmx/3.0/data/dataflow/IMF.STA/IL/13.0.1/USA+CHN+POL+IND+TUR+RUS.RGV_REVS.FTO.M");u.searchParams.set("startPeriod",String(year-2)+"-M01");u.searchParams.set("endPeriod",now.toISOString().slice(0,7).replace("-","-M"));const raw=await boundedText(u,fetch,{accept:"application/vnd.sdmx.structurespecificdata+xml;version=3.0"},2000000);const r=parseImfGold(raw,now);report("IMF",{status:"PARSED",asOf:r.asOf,countries:r.rows.map(x=>({country:x.country,asOf:x.asOf,count:x.rows.length}))});}
 catch(e){report("IMF",{status:"FAILED",failure:safe(e,["Invalid IMF XML","Unexpected IMF series","Invalid IMF gold value","Invalid IMF observation period","No IMF gold observations"])});}
}
await Promise.all([jodi(),ecb(),imf()]);
