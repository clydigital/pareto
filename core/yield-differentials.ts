/** Matched sovereign yields in percentage points, never price-return inputs.
 * EUR uses German federal debt as an explicitly labelled proxy. */
export const FX_SPREADS = [
 ["EURUSD","DE","US"],["GBPUSD","GB","US"],["AUDUSD","AU","US"],
 ["NZDUSD","NZ","US"],["USDJPY","US","JP"],["USDCHF","US","CH"],["USDCAD","US","CA"]
] as const;
export type YieldPoint={date:string;value:number};
export type YieldSeries={id:string;source:string;url:string;rows:YieldPoint[]};
type Color="green"|"red"|"amber"|"grey";
const dayMs=86400000;
const day=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s;
function validate(s:YieldSeries,id:string,now:Date):Map<string,number>{
 if(s.id!==id||!s.source.trim()||!/^https:\/\//.test(s.url))throw Error("Invalid sovereign identity or provenance");
 const out=new Map<string,number>();
 for(const r of s.rows){
  if(!day(r.date)||Date.parse(r.date)>+now||!Number.isFinite(r.value)||r.value< -5||r.value>30||out.has(r.date))throw Error("Invalid/duplicate yield");
  out.set(r.date,r.value);
 }
 return out;
}
function monday(date:string){const t=Date.parse(date),d=new Date(t);return new Date(t-((d.getUTCDay()+6)%7)*dayMs).toISOString().slice(0,10);}
function weeks(rows:YieldPoint[],now:Date){
 const w=new Map<string,YieldPoint>(),current=monday(now.toISOString().slice(0,10));
 for(const r of rows){const k=monday(r.date);if(k<current)w.set(k,{date:k,value:r.value});}
 return [...w.values()];
}
export function signedBand(rows:YieldPoint[],period:number,weekly=false){
 const missing={color:"grey" as Color,position:"INSUFFICIENT_HISTORY",ema:null,lower:null,upper:null,lastBreak:null};
 if(!Number.isInteger(period)||period<2||rows.length<period*5)return missing;
 const tail=rows.slice(-period*5);
 for(let i=1;i<tail.length;i++){const gap=(Date.parse(tail[i].date)-Date.parse(tail[i-1].date))/dayMs;if(gap<=0||gap>(weekly?7:10))return {...missing,position:"GAPPED_HISTORY"};}
 const a=2/(period+1);let ema=tail[0].value,lower=0,upper=0,previous=0,lastBreak:null|{date:string;direction:string}=null;
 for(let i=0;i<tail.length;i++){
  const r=tail[i]; if(i)ema+=a*(r.value-ema);
  if(i<period-1)continue;
  const window=tail.slice(i-period+1,i+1),mean=window.reduce((sum,v)=>sum+v.value,0)/period;
  const sd=Math.sqrt(window.reduce((sum,v)=>sum+(v.value-mean)**2,0)/period);
  lower=ema-sd;upper=ema+sd;
  const side=r.value>upper+1e-8?1:r.value<lower-1e-8?-1:0;
  if(i>=period&&side!==0&&side!==previous)lastBreak={date:r.date,direction:side===1?"ABOVE":"BELOW"};
  previous=side;
 }
 return {ema,lower,upper,lastBreak,position:previous===1?"ABOVE":previous===-1?"BELOW":"INSIDE",color:(previous===1?"green":previous===-1?"red":"amber") as Color};
}
export function buildYieldDifferentials(series:Partial<Record<string,YieldSeries>>,now:Date){
 return FX_SPREADS.flatMap(([pair,base,quote])=>[2,10].map(tenor=>{
  const suffix=String(tenor).padStart(2,"0")+"Y",baseId=base+suffix,quoteId=quote+suffix;
  const a=series[baseId],b=series[quoteId],identity={pair,tenor,baseId,quoteId,unit:"bp",basis:"base minus quote",eurProxy:base==="DE"||quote==="DE"?"Germany":null};
  const unavailable={...identity,asOf:null,spread:null,change:null,status:"UNAVAILABLE",bands:null,sources:null};
  if(!a||!b)return unavailable;
  try{
   const am=validate(a,baseId,now),bm=validate(b,quoteId,now);
   const rows=[...am].filter(([d])=>bm.has(d)).map(([date,v])=>({date,value:(v-bm.get(date)!)*100})).sort((x,y)=>x.date.localeCompare(y.date));
   if(!rows.length)return unavailable;
   const latest=rows.at(-1)!,previous=rows.at(-2),weekly=weeks(rows,now),fresh=+now-Date.parse(latest.date)<=7*dayMs;
   const stale={color:"grey",position:"STALE",ema:null,lower:null,upper:null,lastBreak:null};
   const bands=fresh?{"20D":signedBand(rows,20),"50D":signedBand(rows,50),"20W":signedBand(weekly,20,true),"50W":signedBand(weekly,50,true)}:{"20D":stale,"50D":stale,"20W":stale,"50W":stale};
   return {...identity,asOf:latest.date,spread:latest.value,change:previous?latest.value-previous.value:null,status:fresh?"CURRENT":"STALE",bands,sources:[{id:a.id,source:a.source,url:a.url},{id:b.id,source:b.source,url:b.url}]};
  }catch{return unavailable;}
 }));
}
