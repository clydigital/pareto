import {boundedText,type Observation} from "./official-sources.ts";
export const EIA_WPSR_URL="https://ir.eia.gov/wpsr/table1.csv";
const SOURCE="EIA weekly petroleum balance sheet";
export const petroleumSpecs=[
 ["EIA_CRUDE_STOCKS","US commercial crude inventories","million_barrels"],
 ["EIA_SPR","US strategic petroleum reserve","million_barrels"],
 ["EIA_GASOLINE_STOCKS","US gasoline inventories","million_barrels"],
 ["EIA_DISTILLATE_STOCKS","US distillate inventories","million_barrels"],
 ["EIA_CRUDE_STOCK_CHANGE","US commercial crude weekly stock change","million_barrels"],
 ["EIA_CRUDE_PRODUCTION","US crude production","thousand_bpd"],
 ["EIA_CRUDE_IMPORTS","US crude imports","thousand_bpd"],
 ["EIA_CRUDE_EXPORTS","US crude exports","thousand_bpd"],
 ["EIA_REFINERY_INPUT","US crude refinery inputs","thousand_bpd"],
 ["EIA_PRODUCT_SUPPLIED","US petroleum products supplied","thousand_bpd"],
 ["EIA_PRODUCT_SUPPLIED_4W","US products supplied · four-week average","thousand_bpd"]
] as const;
const iso=(v:string)=>{const m=v.match(/^(\d{2})\/(\d{2})\/(\d{2})$/);if(!m)throw Error("Unexpected EIA date");const d="20"+m[3]+"-"+m[1]+"-"+m[2];if(!Number.isFinite(Date.parse(d))||new Date(d+"T00:00:00Z").toISOString().slice(0,10)!==d)throw Error("Invalid EIA date");return d;};
const num=(v:string)=>/^[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/.test(v)?Number(v.replaceAll(",","")):NaN;
function csvLine(line:string){const cells:string[]=[];let i=0;while(i<line.length){if(line[i]!=='"')throw Error("Expected quoted EIA CSV");i++;let value="",closed=false;while(i<line.length){if(line[i]==='"'){if(line[i+1]==='"'){value+='"';i+=2;continue;}i++;closed=true;break;}value+=line[i++];}if(!closed)throw Error("Truncated CSV");cells.push(value.trim().replace(/\s+/g," "));if(i===line.length)break;if(line[i++]!==",")throw Error("Invalid delimiter");}return cells;}
export function parseWeeklyPetroleum(csv:string,now:Date):Observation[]{
 const lines=csv.replace(/^\uFEFF/,"").replace(/\x1a/g,"").split(/\r?\n/).filter(l=>l.trim()).map(csvLine);
 const stockHeader=lines.findIndex(r=>r[0]==="STUB_1"&&r[3]==="Difference"&&r.length===8);
 const flowHeader=lines.findIndex(r=>r[0]==="STUB_1"&&r[1]==="STUB_2"&&r[4]==="Difference"&&r.length===13);
 if(stockHeader<0||flowHeader<=stockHeader)throw Error("Unknown EIA balance sheet schema");
 const sh=lines[stockHeader],fh=lines[flowHeader],dates=[iso(sh[1]),iso(sh[2]),iso(sh[5])];
 if(fh[2]!==sh[1]||fh[3]!==sh[2]||fh[5]!==sh[5]||fh[7]!==sh[1]||Date.parse(dates[0])>+now||Date.parse(dates[0])-Date.parse(dates[1])!==7*86400000||Date.parse(dates[0])-Date.parse(dates[2])<350*86400000||Date.parse(dates[0])-Date.parse(dates[2])>380*86400000)throw Error("EIA reference dates inconsistent");
 const stocks=lines.slice(stockHeader+1,flowHeader),flows=lines.slice(flowHeader+1),out:Observation[]=[];
 const add=(id:string,date:string,value:number)=>{const spec=petroleumSpecs.find(s=>s[0]===id);if(spec&&Number.isFinite(value)&&Math.abs(value)<1000000)out.push({id,date,value,unit:spec[2],publishedAt:now.toISOString(),source:SOURCE,url:EIA_WPSR_URL,timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"});};
 const exact=(rows:string[][],pred:(r:string[])=>boolean)=>{const match=rows.filter(pred);if(match.length!==1)throw Error("Missing or duplicate EIA metric");return match[0];};
 for(const [id,label] of [["EIA_CRUDE_STOCKS","Commercial (Excluding SPR)"],["EIA_SPR","Strategic Petroleum Reserve (SPR)"],["EIA_GASOLINE_STOCKS","Total Motor Gasoline"],["EIA_DISTILLATE_STOCKS","Distillate Fuel Oil"]]){
  const r=exact(stocks,r=>r[0]===label&&r.length===8);for(const [i,col] of [1,2,5].entries()){const v=num(r[col]);if(v>=0)add(id,dates[i],v);}
  if(id==="EIA_CRUDE_STOCKS")add("EIA_CRUDE_STOCK_CHANGE",dates[0],num(r[3])); // published unrounded difference, not subtraction of rounded stocks
 }
 for(const [id,label,group] of [["EIA_CRUDE_PRODUCTION","Domestic Production","Crude Oil Supply"],["EIA_CRUDE_IMPORTS","Imports","Crude Oil Supply"],["EIA_CRUDE_EXPORTS","Exports","Crude Oil Supply"],["EIA_REFINERY_INPUT","Crude Oil Input to Refineries","Crude Oil Supply"],["EIA_PRODUCT_SUPPLIED","Total","Products Supplied"]]){
  const r=exact(flows,r=>r.length===13&&r[0]===group&&r[1].replace(/^\(\d+\)\s*/,"")===label);
  for(const [i,col] of [2,3,5].entries()){const v=num(r[col]);if(v>=0)add(id,dates[i],v);}
  if(id==="EIA_PRODUCT_SUPPLIED"){const v=num(r[7]);if(v>=0)add("EIA_PRODUCT_SUPPLIED_4W",dates[0],v);}
 }
 if(petroleumSpecs.some(s=>!out.some(r=>r.id===s[0]&&r.date===dates[0])))throw Error("Incomplete EIA latest week");
 return out;
}
export async function fetchWeeklyPetroleum(transport:typeof fetch,now:Date,contact?:string){
 const headers:Record<string,string>={accept:"text/csv"};
 if(contact&&contact.includes("@")&&contact.length<200)headers["User-Agent"]=contact;
 return parseWeeklyPetroleum(await boundedText(new URL(EIA_WPSR_URL),transport,headers,150000),now);
}
