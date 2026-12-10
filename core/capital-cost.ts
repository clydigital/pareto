import {safeSource} from "./macro-conditions.ts";
export const ERP_URL="https://pages.stern.nyu.edu/adamodar/New_Home_Page/home.htm";
export function parseEquityPremium(html:string,now:Date){
 const plain=html.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/\s+/g," ");
 const matches=[...plain.matchAll(/Implied ERP on ([A-Za-z]+ \d{1,2}, \d{4})\s*=\s*(\d+(?:\.\d+)?)\s*%\s*\(Trailing 12 month, with adjusted payout\)/gi)];
 if(matches.length!==1)throw Error("Unrecognized ERP source");
 const time=Date.parse(matches[0][1]+" UTC"),value=Number(matches[0][2]);
 if(!Number.isFinite(time)||time>+now||value<=0||value>20)throw Error("Invalid ERP");
 return {value,date:new Date(time).toISOString().slice(0,10),source:"Aswath Damodaran · adjusted payout implied ERP",url:ERP_URL,observedAt:now.toISOString()};
}
type Bar={time:number;close:number};
export function matchedBeta(stock:Bar[],benchmark:Bar[],session:string){
 const last=(xs:Bar[])=>new Date(xs.at(-1)!.time*1000).toISOString().slice(0,10);
 if(stock.length<253||benchmark.length<253||last(stock)!==session||last(benchmark)!==session)return null;
 const x=stock.slice(-253),y=benchmark.slice(-253);
 if(x.some((v,i)=>v.time!==y[i].time||!Number.isFinite(v.close)||v.close<=0||!Number.isFinite(y[i].close)||y[i].close<=0||i>0&&v.time<=x[i-1].time))return null;
 const r=x.slice(1).map((v,i)=>v.close/x[i].close-1),b=y.slice(1).map((v,i)=>v.close/y[i].close-1),avg=(z:number[])=>z.reduce((p,q)=>p+q,0)/z.length,rm=avg(r),bm=avg(b),den=b.reduce((p,v)=>p+(v-bm)**2,0);
 const beta=den>1e-10?b.reduce((p,v,i)=>p+(v-bm)*(r[i]-rm),0)/den:null;
 return beta!==null&&Number.isFinite(beta)&&beta>=-5&&beta<=10?beta:null;
}
const reviewedSingleClass:Record<string,string>={"US:NVDA":"https://www.sec.gov/Archives/edgar/data/1045810/000104581026000101/R1.htm","US:MSFT":"https://www.sec.gov/Archives/edgar/data/789019/000119312526436133/R1.htm"};
export function estimateCapitalCost(company:any,rf:any,erp:any,beta:number|null,session:string,now:Date,close?:{value:number;session:string;source:string}){

 const m=Array.isArray(company?.metrics)?company.metrics:[],valid=(x:any)=>Number.isFinite(x?.value)&&typeof x.observedAt==="string"&&Date.parse(x.observedAt)<=+now&&safeSource(x.url);
 const pick=(id:string,maxAge:number)=>m.filter((x:any)=>x.id===id&&x.basis==="POINT_IN_TIME"&&valid(x)&&/^\d{4}-\d{2}-\d{2}$/.test(x.period)&&Date.parse(x.period)<=+now&&+now-Date.parse(x.period)<=maxAge*86400000).sort((x:any,y:any)=>y.period.localeCompare(x.period))[0]??null;
 const riskFree=rf?.status==="LATEST_AVAILABLE"&&rf.date===session&&Number.isFinite(rf.value)&&rf.value>=0&&rf.value<25?rf.value:null;
 const premium=erp?.url===ERP_URL&&Number.isFinite(erp.value)&&erp.value>0&&erp.value<=20&&Date.parse(erp.date)<=+now&&+now-Date.parse(erp.date)<=45*86400000&&Date.parse(erp.observedAt)<=+now?erp.value:null;
 const eq=pick("MARKET_CAP",7),latestLong=pick("LONG_TERM_DEBT",180),book=pick("DEBT",180),debt=pick("DEBT_MARKET_VALUE",180)??(book&&(!latestLong||book.period>=latestLong.period)?book:null),kd=pick("MARGINAL_DEBT_COST",45),tax=pick("MARGINAL_TAX_RATE",370);
 const e=eq&&eq.value>0?eq:null,dd=debt&&debt.value>=0?debt:null,k=kd&&kd.value>=0&&kd.value<=100?kd:null,tr=tax&&tax.value>=0&&tax.value<=100?tax:null;
 const ke=riskFree!==null&&premium!==null&&beta!==null?riskFree+beta*premium:null;
 const share=pick("COMMON_SHARES",90),ltFair=pick("LONG_TERM_DEBT_FAIR_VALUE",120),shareClassSource=reviewedSingleClass[company.id];
 const capitalProxy=shareClassSource&&share&&share.value>0&&close?.session===session&&Number.isFinite(close.value)&&close.value>0?{value:share.value*close.value,shares:share.value,sharesDate:share.period,sharesSource:share.url,shareClassSource,price:close.value,priceDate:session,priceSource:close.source,definition:"Indicative common equity capitalization: dated reported shares × current close; assumes unchanged share count/split basis; not an observed market cap"}:null;
 const lt=ltFair??latestLong,proxyWeight=capitalProxy&&lt&&lt.value>=0?100*lt.value/(capitalProxy.value+lt.value):null;
 const conditional=proxyWeight!==null&&ke!==null&&riskFree!==null?{debtWeight:proxyWeight,low:(1-proxyWeight/100)*ke+proxyWeight/100*(riskFree+1)*.79,high:(1-proxyWeight/100)*ke+proxyWeight/100*(riskFree+4)*.79,debt:lt.value,debtDate:lt.period,debtSource:lt.url,debtBasis:lt.id==="LONG_TERM_DEBT_FAIR_VALUE"?"Dated fair value of long-term debt":"Book long-term debt",definition:"Illustrative partial-capital-structure WACC; excludes unverified short debt and separate leases; assumed borrowing spread and federal tax"}:null;
 // Conditional scenarios use the sourced cost of equity but never pretend assumed capital weights or debt costs are observed.
 const scenarios=ke!==null&&riskFree!==null?[0,10,25,40].map(weight=>({debtWeight:weight,low:(1-weight/100)*ke+weight/100*(riskFree+1)*.79,high:(1-weight/100)*ke+weight/100*(riskFree+4)*.79})):[];
 const missing=[riskFree===null?"Nominal 10Y":null,premium===null?"Current ERP":null,beta===null?"252 matched daily returns":null,!e?"Market cap":null,!dd?"Market or total book debt":null,!k?"Marginal debt cost":null,!tr?"Marginal tax rate":null].filter(Boolean);
 const estimate=missing.length===0&&ke!==null?(e.value*ke+dd.value*k.value*(1-tr.value/100))/(e.value+dd.value):null;
 return {id:company.id,session,capitalProxy,conditional,scenarios,riskFree,premium,erpDate:premium!==null?erp.date:null,beta,costEquity:ke,wacc:estimate,missing,inputs:{equity:e,debt:dd,debtCost:k,tax:tr},status:estimate!==null?"MODEL_ESTIMATE":"INPUT_GAPS",debtBasis:dd?.id==="DEBT_MARKET_VALUE"?"Market debt":dd?"Book total debt proxy":null};
}
