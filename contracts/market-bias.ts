/** Dated research judgments, not mechanically generated trade signals. */
export const BIAS_MARKETS=[
 {id:"XAUUSD",label:"Gold",proxy:"GLD",drivers:["Real yields and the dollar","Fed expectations and safe-haven demand","Technical structure"]},
 {id:"SPX",label:"S&P 500",proxy:"SPY",drivers:["Growth and earnings","Breadth and credit","Treasury yields and technical structure"]},
 {id:"DXY",label:"US Dollar",proxy:"UUP",drivers:["Relative monetary conditions","Sovereign yield differentials","Risk appetite"]},
 {id:"WTI",label:"Crude oil",proxy:null,drivers:["Global growth and demand","EIA inventories and production","OPEC+ supply and disruptions","Dollar and energy sector leadership"]},
 {id:"NDX",label:"Nasdaq",proxy:"QQQ",drivers:["Discount rates and real yields","Megacap earnings and AI demand","Technical structure"]},
 {id:"SEMIS",label:"Semiconductors",proxy:"SMH",drivers:["Chip demand, orders and guidance","AI capex, margins and supply","SMH relative to QQQ"]},
 {id:"USDJPY",label:"USD/JPY",proxy:null,drivers:["US–Japan yield differential","Fed and BOJ policy","Yen positioning and risk sentiment"]},
 {id:"EURUSD",label:"EUR/USD",proxy:null,drivers:["Fed–ECB policy differential","US–euro area growth and inflation","Dollar and technical structure"]}
] as const;
export type MarketId=typeof BIAS_MARKETS[number]["id"];
export type Direction="BULLISH"|"LEAN_BULLISH"|"NEUTRAL"|"LEAN_BEARISH"|"BEARISH";
export type Evidence={claim:string;source:string;url:string;observedAt:string;effect:"SUPPORTS"|"CHALLENGES"|"CONTEXT"};
export const HORIZONS=[{id:"SHORT",label:"Short term",range:"1–5 days",legacy:"1–5 sessions"},{id:"MEDIUM",label:"Medium term",range:"2–6 weeks",legacy:"2–6 weeks"},{id:"LONG",label:"Longer term",range:"3–6 months",legacy:"3–6 months"}] as const;
export type Horizon=typeof HORIZONS[number]["legacy"];
export type Assessment={market:MarketId;direction:Direction;confidence:"LOW"|"MEDIUM"|"HIGH";thesis:string;reasons:Evidence[];countercase:string;reviewTrigger:string;asOf:string;reviewBy:string;horizon:Horizon;bullishWeight:number|null;editionId:string};
const directions=["BULLISH","LEAN_BULLISH","NEUTRAL","LEAN_BEARISH","BEARISH"];
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max;
const obj=(v:unknown):Record<string,unknown>=>v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:{};
const stamp=(v:unknown)=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
function safeUrl(v:unknown):v is string{if(!text(v,2048))return false;try{const u=new URL(v);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}}
export function parseAssessment(raw:unknown,now:Date):Assessment|null{
 const r=obj(raw),as=stamp(r.asOf),review=stamp(r.reviewBy);
 if(!BIAS_MARKETS.some(m=>m.id===r.market)||!directions.includes(String(r.direction))||!["LOW","MEDIUM","HIGH"].includes(String(r.confidence))||!HORIZONS.some(h=>h.legacy===r.horizon)||!text(r.editionId,120)||!text(r.thesis,240)||!text(r.countercase,300)||!text(r.reviewTrigger,300)||!Number.isFinite(as)||!Number.isFinite(review)||!Number.isFinite(+now)||as>+now||review<=as||review-as>7*86400000||!Array.isArray(r.reasons)||r.reasons.length<2||r.reasons.length>5)return null;
 const weight=r.bullishWeight===undefined||r.bullishWeight===null?null:r.bullishWeight;
 if(weight!==null&&(typeof weight!=="number"||!Number.isInteger(weight)||weight<0||weight>100))return null;
 if(typeof weight==="number"){
 const expected=weight>=70?"BULLISH":weight>=55?"LEAN_BULLISH":weight<=30?"BEARISH":weight<=45?"LEAN_BEARISH":"NEUTRAL";
 if(r.direction!==expected)return null;
 }
 const reasons:Evidence[]=[];
 for(const v of r.reasons){const e=obj(v),at=stamp(e.observedAt);if(!text(e.claim,300)||!text(e.source,120)||!safeUrl(e.url)||!Number.isFinite(at)||at>as||!["SUPPORTS","CHALLENGES","CONTEXT"].includes(String(e.effect)))return null;reasons.push({claim:e.claim,source:e.source,url:e.url,observedAt:e.observedAt as string,effect:e.effect as Evidence["effect"]});}
 if(!reasons.some(e=>e.effect==="SUPPORTS")||!reasons.some(e=>e.effect==="CHALLENGES"||e.effect==="CONTEXT"))return null;
 return {market:r.market as MarketId,direction:r.direction as Direction,confidence:r.confidence as Assessment["confidence"],thesis:r.thesis,reasons,countercase:r.countercase,reviewTrigger:r.reviewTrigger,asOf:r.asOf as string,reviewBy:r.reviewBy as string,horizon:r.horizon as Horizon,bullishWeight:weight as number|null,editionId:r.editionId};
}
export function readBiases(input:unknown,now:Date){
 const raw=obj(input),list=(raw.version===1||raw.version===2)&&Array.isArray(raw.assessments)&&raw.assessments.length<=200?raw.assessments:[];
 const records=list.map(x=>parseAssessment(x,now)).filter((x):x is Assessment=>x!==null);
 return BIAS_MARKETS.map(m=>{
 const horizons=HORIZONS.map(h=>{
 const items=records.filter(r=>r.market===m.id&&r.horizon===h.legacy).sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf));
 const a=items[0]??null,conflict=a&&items.some(r=>r!==a&&Date.parse(r.asOf)===Date.parse(a.asOf)&&JSON.stringify(r)!==JSON.stringify(a));
 const assessment=conflict?null:a;
 const omission=Array.isArray(raw.unavailable)?raw.unavailable.find(x=>{const o=obj(x);return o.market===m.id&&o.horizon===h.legacy&&text(o.reason,300);}):null;
 return {...h,unavailableReason:omission?obj(omission).reason as string:null,status:assessment?(Date.parse(assessment.reviewBy)<=+now?"EXPIRED":"CURRENT"):"UNAVAILABLE",assessment};
 });
 // Headline is short-term only; never average unlike horizons.
 const short=horizons[0];
 return {...m,status:short.status,assessment:short.assessment,horizons};
 });
}
