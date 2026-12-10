import {safeSource} from "./macro-conditions.ts";
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,unknown>:{};
const str=(x:unknown,max=200):x is string=>typeof x==="string"&&!!x.trim()&&x.length<=max;
const date=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(x)?Date.parse(x):NaN;
const known=(x:unknown,now:Date)=>Number.isFinite(date(x))&&date(x)<=+now;
const instrument=(x:unknown):x is string=>typeof x==="string"&&/^(US|MY|TW):[A-Z0-9][A-Z0-9.-]{0,23}$/.test(x);
const list=(x:unknown,max:number)=>Array.isArray(x)&&x.length<=max?x:[];
const themes=["AI hardware","AI software / cloud","Non-AI technology","Power / grid","Water / cooling","Energy","Cybersecurity","Consumer technology","Banking","Consumer staples","Industrials","Healthcare","Payments","Interactive entertainment","Water infrastructure","Other"] as const;
const metrics={REVENUE:"currency",NET_INCOME:"currency",GROSS_PROFIT:"currency",OPERATING_INCOME:"currency",OCF:"currency",CAPEX:"currency",GROSS_MARGIN:"percent",OPERATING_MARGIN:"percent",FCF:"currency",EBITDA:"currency",DEBT:"currency",LONG_TERM_DEBT:"currency",CASH:"currency",MARKET_CAP:"currency",PE:"multiple",FORWARD_PE:"multiple",EV_EBITDA:"multiple",PEG:"multiple",REVENUE_GROWTH:"percent",REVENUE_MOM:"percent",EPS_GROWTH:"percent",FCF_MARGIN:"percent",ROIC:"percent",CAPEX_REVENUE:"percent",CAPEX_GROWTH:"percent",FCF_GROWTH:"percent",GROSS_MARGIN_CHANGE:"percent",FCF_MARGIN_CHANGE:"percent",CAPEX_REVENUE_CHANGE:"percent",ROIC_PROXY:"percent",INCREMENTAL_ROIC_PROXY:"percent",DA:"currency",CAPEX_DA:"multiple",FCF_OCF:"percent",LONG_TERM_DEBT_GROWTH:"percent",HISTORICAL_DEBT_COST_PROXY:"percent",NOPAT_PROXY:"currency",INVESTED_CAPITAL_PROXY:"currency",MARGINAL_DEBT_COST:"percent",MARGINAL_TAX_RATE:"percent",DEBT_MARKET_VALUE:"currency",COMMON_SHARES:"shares",LONG_TERM_DEBT_FAIR_VALUE:"currency"} as const;
type MetricId=keyof typeof metrics;
export function readFundamentals(input:unknown,now:Date){
 const r=obj(input),raw=r.version===1?list(r.companies,300):[],companies=raw.flatMap(x=>{
 const c=obj(x);if(!instrument(c.id)||!str(c.name,100)||!themes.includes(c.theme as typeof themes[number])||c.currency!==(c.id.startsWith("US:")?"USD":c.id.startsWith("TW:")?"TWD":"MYR"))return [];
 const rows=list(c.metrics,500).flatMap(x=>{const m=obj(x);
 if(!str(m.id,40)||!Object.hasOwn(metrics,m.id)||typeof m.value!=="number"||!Number.isFinite(m.value)||Math.abs(m.value)>1e16||m.unit!==metrics[m.id as MetricId]||m.unit==="currency"&&m.currency!==c.currency||!["TTM","FY","QUARTER","MONTH","FORWARD","POINT_IN_TIME"].includes(String(m.basis))||!str(m.period,60)||!known(m.publishedAt,now)||!known(m.observedAt,now)||date(m.publishedAt)>date(m.observedAt)||!safeSource(m.url)||!str(m.source,120)||!str(m.definition,300))return [];
 if(m.basis==="MONTH"&&(!c.id.startsWith("TW:")||!["REVENUE","REVENUE_GROWTH","REVENUE_MOM"].includes(String(m.id))))return [];
 if(m.basis==="FORWARD"&&m.id!=="FORWARD_PE"&&m.id!=="EPS_GROWTH"&&m.id!=="REVENUE_GROWTH"&&m.id!=="EBITDA"&&m.id!=="REVENUE"&&m.id!=="PEG")return [];
 if(m.id==="FORWARD_PE"&&m.basis!=="FORWARD")return [];
 return [{id:m.id,value:m.value,unit:String(m.unit),basis:String(m.basis),period:m.period,publishedAt:m.publishedAt as string,observedAt:m.observedAt as string,source:m.source,url:m.url,definition:m.definition}];
 });
 // Keep individual accounting periods/bases; never compare forecast and trailing multiples as identical.
 const latest=new Map<string,typeof rows[number]>(),conflicts=new Set<string>();
 for(const m of rows.sort((a,b)=>date(a.observedAt)-date(b.observedAt))){const key=[m.id,m.basis,m.period].join("|"),old=latest.get(key);if(old&&date(old.observedAt)===date(m.observedAt)&&JSON.stringify(old)!==JSON.stringify(m))conflicts.add(key);else if(!old||date(m.observedAt)>date(old.observedAt)){latest.set(key,m);conflicts.delete(key);}}
 const reference=rows.filter(m=>m.id==="REVENUE"&&["FY","QUARTER","TTM"].includes(m.basis)).map(m=>m.period.slice(-10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort().at(-1);
 const observations=[...latest.entries()].filter(([k,m])=>!conflicts.has(k)&&!(reference&&m.basis==="POINT_IN_TIME"&&["CASH","DEBT","LONG_TERM_DEBT","LONG_TERM_DEBT_FAIR_VALUE","COMMON_SHARES"].includes(m.id)&&Date.parse(m.period)<Date.parse(reference)-120*86400000)).map(([,m])=>m).sort((a,b)=>date(b.observedAt)-date(a.observedAt));
 return [{id:c.id,name:c.name,theme:String(c.theme),currency:String(c.currency),metrics:observations}];
 });
 const ids=new Map<string,number>();for(const c of companies)ids.set(c.id,(ids.get(c.id)??0)+1);
 const valid=companies.filter(c=>ids.get(c.id)===1);
 return {companies:valid,themes:themes.map(name=>({name,companies:valid.filter(c=>c.theme===name).map(c=>c.id)})),coverage:{companies:valid.length,withMetrics:valid.filter(c=>c.metrics.length>0).length}};
}
const creators=["StockedUp","Wall Street Truth Bombs","FXEvolution","TraderNick","MeetKevin","ClearValueTax"] as const;
export function readIntelligence(input:unknown,now:Date){
 const r=obj(input),raw=r.version===1?list(r.records,500):[],items=raw.flatMap(x=>{
 const s=obj(x);
 if(!str(s.id,100)||!str(s.title,200)||!["MATERIAL_EVENT","NEWS","CREATOR","X_WIRE","RESEARCH"].includes(String(s.kind))||!known(s.publishedAt,now)||!known(s.retrievedAt,now)||date(s.publishedAt)>date(s.retrievedAt)||!str(s.publisher,120)||!safeSource(s.url)||!str(s.summary,1000)||!str(s.whyItMatters,500)||!str(s.countercase,500)||!str(s.nextCheck,500))return [];
 if(s.kind==="CREATOR"&&!creators.includes(s.publisher as typeof creators[number]))return [];
 const transcript=s.kind==="CREATOR"?String(s.transcriptStatus):"NOT_APPLICABLE";
 if(s.kind==="CREATOR"&&!["FULL","PARTIAL","UNAVAILABLE"].includes(transcript))return [];
 const claims=list(s.claims,20).flatMap(x=>{const c=obj(x);if(!str(c.text,500)||!["SOURCE_REPORTED","INDEPENDENTLY_VERIFIED","INTERPRETATION","CREATOR_VIEW"].includes(String(c.kind)))return [];
 if(c.kind==="INDEPENDENTLY_VERIFIED"&&(!safeSource(c.evidenceUrl)||!known(c.evidenceAt,now)||date(c.evidenceAt)>date(s.retrievedAt)))return [];
 if(s.kind==="CREATOR"&&transcript==="UNAVAILABLE"&&c.kind==="CREATOR_VIEW")return [];
 return [{text:c.text,kind:String(c.kind),evidenceUrl:safeSource(c.evidenceUrl)?c.evidenceUrl:null,evidenceAt:known(c.evidenceAt,now)?c.evidenceAt as string:null}];
 });
 if(s.kind==="CREATOR"&&transcript==="UNAVAILABLE"&&(s.summaryBasis!=="METADATA_ONLY"||claims.length))return [];
 if(s.kind==="CREATOR"&&transcript!=="UNAVAILABLE"&&s.summaryBasis!=="TRANSCRIPT")return [];
 return [{id:s.id,title:s.title,kind:String(s.kind),publisher:s.publisher,url:s.url,publishedAt:s.publishedAt as string,retrievedAt:s.retrievedAt as string,summary:s.summary,whyItMatters:s.whyItMatters,countercase:s.countercase,nextCheck:s.nextCheck,transcriptStatus:transcript,claims,instruments:[...new Set(list(s.instruments,50).filter(instrument))],themes:[...new Set(list(s.themes,20).filter(t=>themes.includes(t as typeof themes[number])))]}];
 });
 const counts=new Map<string,number>();for(const i of items)counts.set(i.id,(counts.get(i.id)??0)+1);
 return {records:items.filter(i=>counts.get(i.id)===1).sort((a,b)=>date(b.publishedAt)-date(a.publishedAt)),creatorUniverse:creators};
}
