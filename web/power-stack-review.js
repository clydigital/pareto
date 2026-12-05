// Historical qualitative decision records only, no canonical position or trade fields.
const str=(x,n)=>typeof x==="string"&&x.trim()&&x.length<=n?x:null;
const dated=(x,limit)=>str(x,40)&&/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(x)&&Number.isFinite(Date.parse(x))&&Date.parse(x)<=limit?x:null;
export function readPowerStackReview(rows,now=Date.now()){
 const empty={status:"UNAVAILABLE",decisionWatch:[],history:[]};
 if(!Array.isArray(rows)||rows.length!==1)return empty;
 const r=rows[0],asOf=dated(typeof r?.edition_as_of==="string"?r.edition_as_of.replace(" ","T"):null,now);
 if(!asOf||!Array.isArray(r.decision_watch)||!Array.isArray(r.decision_history)||r.decision_watch.length>100||r.decision_history.length>100)return empty;
 const limit=Date.parse(asOf);
 const decisionWatch=r.decision_watch.flatMap(x=>{
 const ticker=str(x?.ticker,24),group=x?.group,asOf=dated(x?.asOf,limit),summary=str(x?.summary,1200),condition=str(x?.condition,600),watch=str(x?.watch,600);
 return ticker&&["BUY","SELL","CONSIDER"].includes(group)&&asOf&&summary?[{ticker,group,asOf,summary,condition,watch}]:[];
 });
 const history=r.decision_history.flatMap(x=>{
 const name=str(x?.name,100),asOf=dated(x?.asOf,limit),verdict=str(x?.verdict,120),why=str(x?.why,1200);
 return name&&asOf&&verdict&&why?[{name,asOf,verdict,why}]:[];
 });
 return {status:"HISTORICAL",asOf,decisionWatch,history,rejected:r.decision_watch.length+r.decision_history.length-decisionWatch.length-history.length};
}
