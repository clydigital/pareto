import type {Source,Measurement} from "./brain-contract.ts";
const DAY=86400000;
const record=(x:any)=>x&&typeof x==="object"&&!Array.isArray(x)?x:{};
const list=(x:any):any[]=>Array.isArray(x)?x:[];
const finite=(x:any):x is number=>typeof x==="number"&&Number.isFinite(x);
const stamp=(x:any,now:Date,max:number)=>typeof x==="string"&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x&&Date.parse(x)<=+now&&+now-Date.parse(x)<=max*DAY?x:null;
const period=(x:any,ret:string,max:number)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x&&Date.parse(x)<=Date.parse(ret)&&Date.parse(ret)-Date.parse(x)<=max*DAY;
type Add=(s:Omit<Source,"id"|"rights">,m?:Omit<Measurement,"id"|"sourceId">)=>void;
export function appendKeylessEvidence(model:unknown,now:Date,add:Add,gaps:string[]){
 const o=record(model),m=record(o.keylessMacro),social=record(o.keylessSocial);
 if(!o.keylessMacro&&!o.keylessSocial)return;
 const get=(key:string,days:number)=>{const x=record(m[key]),at=stamp(x.successAt,now,days);return x.status==="UPDATED"&&at?{at,v:x.value}:null;};
 const base=(originalId:string,publisher:string,url:string,at:string,summary:string):Omit<Source,"id"|"rights">=>({originalId,publisher,url,class:"MARKET_DATA",observedAt:at,retrievedAt:at,summary:summary.slice(0,1500),primaryRegion:"US",affectedRegions:["Asia","Europe"]});
 const measurement=(instrument:string,metric:string,value:number,unit:string,p:string,at:string,method:string,basis:string,currency="not applicable"):Omit<Measurement,"id"|"sourceId">=>({instrument,metric,value,unit,currency,period:p,basis,adjustment:"source definition",benchmark:"none",method,observedAt:at});
 const tic=get("tic",45),v=record(tic?.v),month=v.observedMonth;
 const rows=list(v.rows).filter(r=>["Japan","United Kingdom","China, Mainland","Grand Total","Of Which: Foreign Official"].includes(r?.country)&&Array.isArray(r.usdBillions)&&r.usdBillions.length===13&&r.usdBillions.every((x:any)=>finite(x)&&x>=0));
 const total=rows.find(r=>r.country==="Grand Total");
 if(tic&&v.scope==="HOLDINGS_NOT_NET_PURCHASES"&&v.unit==="USD_BILLIONS"&&typeof month==="string"&&/^\d{4}-\d{2}$/.test(month)&&period(month+"-01",tic.at,140)&&total&&new Set(rows.map(r=>r.country)).size===rows.length){
  const summary=rows.map(r=>r.country+" "+r.usdBillions[0]+" USD bn; 1m holdings change "+(r.usdBillions[0]-r.usdBillions[1]).toFixed(2)+"; 12m "+(r.usdBillions[0]-r.usdBillions[12]).toFixed(2)).join(" | ");
  add(base("tic:holdings:"+month,"US Treasury TIC","https://home.treasury.gov/data/treasury-international-capital-tic-system",tic.at,"Month "+month+"; "+summary+". Holdings, not net purchases. Monthly lag; capture clock not release time."),measurement("US_TIC_HOLDINGS","Foreign holdings of Treasury securities",total.usdBillions[0],"USD billions",month,tic.at,"Treasury TIC table 5","Dated holdings stock, not flows","USD"));
 }else gaps.push("TIC holdings: no eligible dated observation; no inference about foreign demand.");
 const tff=get("tff",10),tv=record(tff?.v),latest=new Map<string,any>();
 if(tff&&tv.scope==="FUTURES_ONLY")for(const r of list(tv.rows)){if(!["099741","097741","096742","043602","13874+","20974+"].includes(r?.code)||!period(r.date,tff.at,21)||!finite(r.assetManagerNetPctOI)||!finite(r.leveragedMoneyNetPctOI)||Math.abs(r.assetManagerNetPctOI)>100||Math.abs(r.leveragedMoneyNetPctOI)>100)continue;const p=latest.get(r.code);if(!p||r.date>p.date)latest.set(r.code,r);}
 if(tff&&latest.size){const labels:Record<string,string>={"099741":"EUR","097741":"JPY","096742":"GBP","043602":"US10Y","13874+":"SPX","20974+":"NDX"};const rr=[...latest.values()].sort((a,b)=>a.code.localeCompare(b.code));add(base("tff:"+rr.map(r=>r.code+":"+r.date).join("|"),"CFTC TFF futures only","https://publicreporting.cftc.gov/Commitments-of-Traders/TFF-Futures-Only/gpe5-46if",tff.at,rr.map(r=>labels[r.code]+" "+r.date+": asset manager net/OI "+r.assetManagerNetPctOI.toFixed(2)+"%; leveraged money net/OI "+r.leveragedMoneyNetPctOI.toFixed(2)+"%").join(" | ")+". Futures positioning, not cash flows or intent; report dates separate from capture. Coverage "+rr.length+"/6."));}
 else gaps.push("CFTC TFF: no eligible dated category-positioning evidence.");
 const stress=get("financialStress",10),sv=record(stress?.v);let count=0;
 if(stress&&sv.basis==="WEEKLY_CURRENT_VINTAGE")for(const id of ["NFCI","ANFCI","STLFSI4"]){const r=list(sv.series).find(x=>x?.id===id),p=record(r?.latest);if(!period(p.date,stress.at,14)||!finite(p.value)||Math.abs(p.value)>100)continue;const obs=list(r.observations).find(x=>period(x?.date,stress.at,21)&&Date.parse(p.date)-Date.parse(x.date)===7*DAY&&finite(x.value));const delta=obs?p.value-obs.value:null;add(base("stress:"+id+":"+p.date,"FRED "+id,"https://fred.stlouisfed.org/series/"+id,stress.at,id+" week ending "+p.date+" = "+p.value+"; adjacent weekly change "+(delta===null?"unknown":delta.toFixed(4))+". Current vintage; capture not release clock. Related measures, not independent votes."),measurement(id,"Financial conditions/stress index",p.value,"index",p.date,stress.at,"FRED "+id,"Weekly current vintage"));count++;}
 if(count<3)gaps.push("US financial stress: "+count+"/3 eligible weekly series; not global OFR.");
 // RSS is discovery, not verified content. Social has unknown observation time;
 // neither is admitted as a dated market measurement or primary event claim.
 const rss=["fedPolicy","fedSpeech","secPress","secSuspensions"].map(k=>{const x=get(k,1);return k+" "+(x?list(x.v).length+" discovery links":String(record(m[k]).status??"UNAVAILABLE").slice(0,40));});
 gaps.push("Official RSS discovery only: "+rss.join("; ")+". Open material originals; no event claim from headline.");
 const sr=["tradestie","apewisdom"].map(k=>{const x=record(social[k]),at=stamp(x.successAt,now,1);return k+" "+(x.status==="UPDATED"&&at?list(x.rows).length+" discovery rows captured "+at:String(x.status??"UNAVAILABLE").slice(0,40));});
 gaps.push("Social discovery: "+sr.join("; ")+". Source observation time unknown; shared Reddit root; no aligned signal or raw feed in packet. Read private snapshot separately.");
}
