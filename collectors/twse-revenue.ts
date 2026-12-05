import {boundedText} from "./official-sources.ts";
export const TWSE_REVENUE_URL="https://openapi.twse.com.tw/v1/opendata/t187ap05_L";
// Open Government Data License v1.0: https://data.gov.tw/en/datasets/18420
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function rocDate(x:unknown){if(typeof x!=="string"||!/^\d{7}$/.test(x))throw Error("Invalid ROC date");const s=(1911+Number(x.slice(0,3)))+"-"+x.slice(3,5)+"-"+x.slice(5);if(!day(s))throw Error("Invalid Gregorian date");return s;}
const num=(x:unknown)=>typeof x==="string"&&/^-?\d+(?:\.\d+)?$/.test(x)?Number(x):NaN;
export function parseTwseRevenue(payload:unknown,now:Date){
 if(!Array.isArray(payload)||payload.length>3000)throw Error("Invalid TWSE envelope");
 const rows=payload.filter(x=>x?.["公司代號"]==="2330");if(rows.length!==1||rows[0]["公司名稱"]!=="台積電")throw Error("TSMC identity mismatch");
 const r=rows[0],tableDate=rocDate(r["出表日期"]),period=rocDate(String(r["資料年月"])+"01");
 const monthEnd=new Date(Date.UTC(Number(period.slice(0,4)),Number(period.slice(5,7)),1)).toISOString().slice(0,10);
 if(tableDate<monthEnd||Date.parse(tableDate)>+now)throw Error("Invalid monthly disclosure dates");
 const revenue=num(r["營業收入-當月營收"]),prior=num(r["營業收入-上月營收"]),yearAgo=num(r["營業收入-去年當月營收"]);
 if(![revenue,prior,yearAgo].every(v=>Number.isSafeInteger(v)&&v>0&&v<1e12))throw Error("Invalid TSMC monthly amounts");
 const yoy=100*(revenue/yearAgo-1),mom=100*(revenue/prior-1);
 if(!Number.isFinite(num(r["營業收入-去年同月增減(%)"]))||Math.abs(yoy-num(r["營業收入-去年同月增減(%)"]))>.02||!Number.isFinite(num(r["營業收入-上月比較增減(%)"]))||Math.abs(mom-num(r["營業收入-上月比較增減(%)"]))>.02)throw Error("TWSE growth discrepancy");
 // Table date is not company publication time; use observed time, never a synthetic first disclosure timestamp.
 const metrics=[["REVENUE",revenue*1000,"currency","Monthly operating revenue; source values in thousand TWD, converted to TWD"],["REVENUE_GROWTH",yoy,"percent","Monthly revenue change versus same month previous year"],["REVENUE_MOM",mom,"percent","Monthly revenue change versus prior month"]].map(([id,value,unit,definition])=>({id,value,unit,...(unit==="currency"?{currency:"TWD"}:{}),basis:"MONTH",period:period.slice(0,7),publishedAt:now.toISOString(),observedAt:now.toISOString(),source:"TWSE open data · table "+tableDate,url:"https://data.gov.tw/en/datasets/18420",definition:definition+"; table date only, availability observed at retrieval, not publication time."}));
 return {id:"TW:2330",name:"TSMC",theme:"AI hardware",currency:"TWD",metrics};
}
export async function fetchTwseRevenue(transport:typeof fetch,now:Date){return parseTwseRevenue(JSON.parse(await boundedText(new URL(TWSE_REVENUE_URL),transport,{accept:"application/json"},2500000)),now);}
