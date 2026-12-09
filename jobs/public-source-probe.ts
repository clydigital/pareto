import {collectKeylessSocial} from "../collectors/keyless-social.ts";
import {collectKeylessMacro,tffUrl,stressUrl,parseTff,parseFinancialStress} from "../collectors/keyless-macro.ts";
// Manual no-write diagnostic. Never prints raw observations, credentials, or content.
import {boundedText,officialFailure} from "../collectors/official-sources.ts";
import {csvRows,parseJodi,fetchImfGold} from "../collectors/official-extensions.ts";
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
 try{const rows=csvRows(raw.replace(/^\uFEFF/,""),500000),header=(rows.shift()??[]).map(v=>v.trim().toUpperCase()),keys=["REF_AREA","TIME_PERIOD","ENERGY_PRODUCT","FLOW_BREAKDOWN","UNIT_MEASURE","OBS_VALUE","ASSESSMENT_CODE"];diagnostic.sourceRows=rows.length;diagnostic.columns=header.length;diagnostic.missingColumns=keys.filter(k=>!header.includes(k));diagnostic.products=count(rows,header.indexOf("ENERGY_PRODUCT"),["CRUDEOIL","TOTCRUDE"]);diagnostic.units=count(rows,header.indexOf("UNIT_MEASURE"),["KBD","KBBL"]);diagnostic.monthFormats={iso:rows.filter(r=>/^\d{4}-\d{2}$/.test(r[header.indexOf("TIME_PERIOD")]??"")).length,sdmx:rows.filter(r=>/^\d{4}-M\d{2}$/.test(r[header.indexOf("TIME_PERIOD")]??"")).length};}
 catch(e){diagnostic.scanFailure=safe(e,["CSV row bound","Incomplete CSV"]);}
 try{const r=parseJodi(raw,now);report("JODI",{status:"PARSED",asOf:r.asOf,rows:r.rows.length,...diagnostic});}
 catch(e){report("JODI",{status:"PARSE_FAILED",failure:safe(e,["CSV row bound","Incomplete CSV","Invalid JODI header","Duplicate JODI series","No JODI observations"]),...diagnostic});}
}
async function ecb(full=false){
 const expected=expectedEcbReference(now);
 try{const raw=await boundedText(new URL("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist"+(full?"":"-90d")+".xml"),fetch,{accept:"application/xml,text/xml"},full?12000000:1000000,undefined,full?25000:12000);const points=parseEcbXml(raw,expected);report(full?"ECB_FULL":"ECB_90D",{status:"PARSED",expected,asOf:points.at(-1)?.date,count:points.length});}
 catch(e){report(full?"ECB_FULL":"ECB_90D",{status:"FAILED",failure:safe(e,["Unexpected ECB XML","Invalid ECB XML date","Invalid ECB XML rate","Unexpected ECB fixing day","Empty ECB XML"])});}
}
async function imf(){
 try{const r=await fetchImfGold(fetch,now,(representation,raw)=>{
  const shape:any={representation,bytes:Buffer.byteLength(raw),xml:/^\s*(?:<\?xml|<[\w:]+)/i.test(raw),html:/^\s*(?:<!doctype|<html)/i.test(raw),structureSpecific:/StructureSpecificData\b/.test(raw),series:/<Series\b/.test(raw),observations:/<Obs\b/.test(raw),expectedDsd:raw.includes("DSD_IL.13.0.0"),ilStructure:raw.includes("DSD_IL"),goldIndicator:raw.includes("RGV_REVS")};
  try{const j=JSON.parse(raw);const fields=["data","dataSets","structures","structure","meta","header","errors","message","status","code"];shape.json=true;shape.rootFields=fields.filter(k=>Object.hasOwn(j??{},k));shape.dataFields=fields.filter(k=>Object.hasOwn(j?.data??{},k));shape.datasetCount=Array.isArray(j?.data?.dataSets)?j.data.dataSets.length:Array.isArray(j?.dataSets)?j.dataSets.length:null;shape.structureCount=Array.isArray(j?.data?.structures)?j.data.structures.length:null;}catch{shape.json=false;}
  report("IMF_REPRESENTATION",shape);
 });report("IMF",{status:"PARSED",asOf:r.asOf,countries:r.rows.map(x=>({country:x.country,asOf:x.asOf,count:x.rows.length}))});}
 catch(e){report("IMF",{status:"FAILED",failure:safe(e,["Invalid IMF XML","Unexpected IMF series","Invalid IMF gold value","Invalid IMF observation period","No IMF gold observations"])});}
}
async function keyless(){
 // Explicit manual diagnostic only. No private data, credentials, storage writes,
 // automatic retries or production cooldown changes. SEC contact-gated feeds excluded.
 const [social,macro]=await Promise.all([collectKeylessSocial({},fetch,now),collectKeylessMacro({},fetch,now)]);
 for(const [lane,r] of [["social",social],["macro",macro]] as const){
  for(const [id,status] of Object.entries(r.statuses))report(id,{lane,status});
 }
}
async function macroRepair(){
 // Only the two previously failed schema checks. No retry, no cache write,
 // no SEC contact, no credentials. Log bounded structural metadata only.
 await Promise.all(["tff","financialStress"].map(async id=>{
  const isTff=id==="tff";let body:string;
  try{body=await boundedText(isTff?tffUrl():stressUrl(now),fetch,{Accept:isTff?"application/json":"text/csv","User-Agent":"Pareto research (+https://github.com/clydigital/pareto)"},isTff?1800000:400000,undefined,10000);}
  catch(e){report(id,{status:officialFailure(e)});return;}
  const shape:any={bytes:Buffer.byteLength(body),html:/^\s*<(?:!doctype|html)/i.test(body)};
  try{
   if(isTff){const raw=JSON.parse(body);shape.array=Array.isArray(raw);if(Array.isArray(raw)){shape.rows=raw.length;const columns=["cftc_contract_market_code","market_and_exchange_names","report_date_as_yyyy_mm_dd","open_interest_all","asset_mgr_positions_long","asset_mgr_positions_short","lev_money_positions_long","lev_money_positions_short"];shape.missing=columns.filter(k=>raw.some(r=>!Object.hasOwn(r??{},k)));shape.identities=[...new Set(raw.map(r=>String(r?.cftc_contract_market_code??"")+" | "+String(r?.market_and_exchange_names??"")))].slice(0,12).map(x=>/^[\w .,+&()|/-]{1,140}$/.test(x)?x:"UNEXPECTED_IDENTITY");shape.duplicateKeys=raw.length-new Set(raw.map(r=>String(r?.cftc_contract_market_code)+"|"+String(r?.report_date_as_yyyy_mm_dd))).size;shape.numericInvalid=columns.slice(3).filter(k=>raw.some(r=>!/^\d+(?:\.0+)?$/.test(String(r?.[k]??""))));}const p=parseTff(raw,now);report(id,{status:"PARSED",coverage:6-p.missingCodes.length,count:p.rows.length,...shape});}
   else{const lines=body.replace(/^\uFEFF/,"").trim().split(/\r?\n/);shape.rows=Math.max(0,lines.length-1);shape.headerFields=lines[0]?.split(",").map(x=>x.trim().replace(/^"([^"]*)"$/,"$1")).filter(x=>/^(?:DATE|observation_date|NFCI|ANFCI|STLFSI4)$/.test(x));shape.columnCount=lines[0]?.split(",").length;shape.invalidDates=lines.slice(1).filter(x=>!/^\s*"?\d{4}-\d{2}-\d{2}"?,/.test(x)).length;shape.weekdays=[...new Set(lines.slice(1).map(x=>new Date(x.split(",")[0].trim().replace(/^"([^"]*)"$/,"$1")).getUTCDay()).filter(Number.isFinite))];const p=parseFinancialStress(body,now);report(id,{status:"PARSED",coverage:p.series.filter(s=>s.latest).length,...shape});}
  }catch(e){report(id,{status:safe(e,["TFF_ENVELOPE","TFF_IDENTITY","TFF_VALUES","STRESS_SCHEMA","STRESS_DATE","STRESS_VALUE"]),...shape});}
 }));
}
const selection=process.env.PARETO_PROBE_SOURCE??"all";
if(selection==="keyless-macro-repair")await macroRepair();
else if(selection==="keyless")await keyless();
else if(selection==="imf-ecb-full")await Promise.all([imf(),ecb(true)]);
else if(selection==="imf")await imf();
else if(selection==="ecb-full")await ecb(true);
else if(selection==="all")await Promise.all([jodi(),ecb(),imf()]);
else throw Error("Invalid probe source");
