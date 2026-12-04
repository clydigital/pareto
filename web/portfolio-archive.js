// Dated archive, not a current brokerage position or a canonical portfolio.
const ticker=x=>typeof x==="string"&&/^[A-Z0-9][A-Z0-9.-]{0,23}$/.test(x);
const text=(x,max)=>typeof x==="string"&&x.length<=max&&x.trim()?x:null;
const date=x=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x?x:null;
const positive=x=>typeof x==="number"&&Number.isFinite(x)&&x>0&&x<=1e12?x:null;
export function readPortfolioArchive(rows,now=Date.now()){
 if(!Array.isArray(rows)||rows.length>1)throw Error("Invalid archive projection");
 if(!rows.length)return {status:"UNAVAILABLE",holdings:[],watchlist:[]};
 const r=rows[0],asOf=date(r.snapshot_as_of);
 if(!asOf||Date.parse(asOf)>now||!Array.isArray(r.holdings)||r.holdings.length>100||!Array.isArray(r.watchlist)||r.watchlist.length>200)throw Error("Invalid archive");
 const map=x=>{if(!x||!ticker(x.ticker)||!text(x.name,100)||!text(x.market,40))return null;return {ticker:x.ticker,name:x.name,market:x.market};};
 const holdings=r.holdings.flatMap(x=>{
  const i=map(x);if(!i)return [];
  const q=date(x.quantityAsOf),quantity=positive(x.quantity);
  const asOf=q&&Date.parse(q)<=now?q:null;
  return [{...i,currency:["USD","MYR"].includes(x.currency)?x.currency:null,quantity,averageCost:positive(x.averageCost),quantityAsOf:asOf,recordStatus:asOf&&quantity!==null&&x.notReconfirmed===false?"LAST_REPORTED":"UNCONFIRMED"}];
 });
 const watchlist=r.watchlist.flatMap(x=>{const i=map(x);return i?[{...i,theme:text(x.theme,100)}]:[];});
 return {status:"HISTORICAL",asOf,holdingsAsOf:date(r.holdings_as_of),watchlistAsOf:date(r.watchlist_as_of),holdings,watchlist,rejected:r.holdings.length+r.watchlist.length-holdings.length-watchlist.length,cashStatus:"UNVERIFIED"};
}
