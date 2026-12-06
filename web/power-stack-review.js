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

// Historical group labels never become current decisions. Only exact known US
// ticker identities match research candidates; MY and non-equity gaps stay explicit.
export function powerResearchCoverage(archive,reviews,now=Date.now()){
 const watch=archive?.status==="HISTORICAL"?archive.decisionWatch:[];
 const equity=(Array.isArray(reviews)?reviews:[]).filter(x=>x.kind==="EQUITY"&&/^US:[A-Z][A-Z0-9.-]{0,15}$/.test(x.instrument));
 const excluded=new Set(["YTLPOWR","DAYANG","XAUUSD"]);
 const rows=watch.map(w=>{const matches=excluded.has(w.ticker)?[]:equity.filter(x=>x.instrument==="US:"+w.ticker);const current=matches.filter(x=>Date.parse(x.asOf)>Date.parse(w.asOf)&&Date.parse(x.reviewBy)>now);return {...w,reviews:matches,state:current.length?"CURRENT REVIEW":matches.length?"REVIEW DUE / OLDER":"NO NEW REVIEW"};});
 const watched=new Set(rows.filter(x=>!excluded.has(x.ticker)).map(x=>"US:"+x.ticker));
 return {rows,current:rows.filter(x=>x.state==="CURRENT REVIEW").length,due:rows.filter(x=>x.state==="REVIEW DUE / OLDER").length,missing:rows.filter(x=>x.state==="NO NEW REVIEW").length,other:equity.filter(x=>!watched.has(x.instrument))};
}
