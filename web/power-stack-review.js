import {MY_EQUITY_CODES,equityReviewIdentity} from "./research-report-index.js";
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

// Historical labels never become current decisions. Verified Bursa aliases map
// only to their exact numeric exchange identifiers. Other markets remain explicit.
export function powerResearchCoverage(archive,reviews,now=Date.now()){
 const watch=archive?.status==="HISTORICAL"?archive.decisionWatch:[];
 const localAliases=Object.freeze({TNB:"MY:5347",TENAGA:"MY:5347",YTLPOWR:"MY:6742",YTLPOWER:"MY:6742",DAYANG:"MY:5141","5347":"MY:5347","6742":"MY:6742","5141":"MY:5141"});
 const identity=t=>Object.hasOwn(localAliases,t)?localAliases[t]:Object.hasOwn(MY_EQUITY_CODES,t)?t:equityReviewIdentity("US:"+t)?"US:"+t:null;
 const latest=new Map();
 for(const x of Array.isArray(reviews)?reviews:[]){
  if(x.kind!=="EQUITY"||!equityReviewIdentity(x.instrument))continue;
  const as=Date.parse(x.asOf),by=Date.parse(x.reviewBy);
  if(!Number.isFinite(as)||!Number.isFinite(by)||as>now||by<=as)continue;
  const key=x.instrument+"|"+(x.horizon??""),old=latest.get(key);
  if(!old||as>Date.parse(old.asOf)||(as===Date.parse(old.asOf)&&x.status==="REVIEW_DUE"))latest.set(key,x);
 }
 const equity=[...latest.values()];
 const rows=watch.map(w=>{
  const instrument=identity(w.ticker);
  const matches=instrument?equity.filter(x=>x.instrument===instrument):[];
  const current=matches.filter(x=>x.status!=="REVIEW_DUE"&&Date.parse(x.asOf)>Date.parse(w.asOf)&&Date.parse(x.reviewBy)>now);
  return {...w,instrument,reviews:matches,scope:instrument?(instrument.startsWith("MY:")?"MY_REVIEW":"US_REVIEW"):"OUTSIDE_REVIEW_CONTRACT",state:current.length?"CURRENT REVIEW":matches.length?"REVIEW DUE / OLDER":"NO NEW REVIEW"};
 });
 const watched=new Set(rows.map(x=>x.instrument).filter(Boolean));
 return {rows,current:rows.filter(x=>x.state==="CURRENT REVIEW").length,due:rows.filter(x=>x.state==="REVIEW DUE / OLDER").length,missing:rows.filter(x=>x.state==="NO NEW REVIEW").length,outside:rows.filter(x=>x.scope==="OUTSIDE_REVIEW_CONTRACT").length,other:equity.filter(x=>!watched.has(x.instrument))};
}
