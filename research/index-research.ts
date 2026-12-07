// Index and fund source identities; only observations from the existing
// authorised snapshot, not scraped constituent/weight data or exact cash quotes.
export const INDEX_RESEARCH=[
 {id:"SPX",proxy:"SPY",label:"S&P 500",source:"https://www.spglobal.com/spdji/en/indices/equity/sp-500/",test:"Compare RSP participation, sector dispersion and issuer earnings."},
 {id:"NDX",proxy:"QQQ",label:"Nasdaq-100",source:"https://indexes.nasdaqomx.com/Index/overview/NDX",test:"Compare chip leadership, real yields and cash conversion of major issuers."},
 {id:"RUT",proxy:"IWM",label:"Russell 2000",source:"https://www.lseg.com/en/ftse-russell/indices/russell-2000-index",test:"Compare bank lending, real domestic demand and refinancing conditions."},
 {id:"DJIA",proxy:"DIA",label:"Dow Jones Industrial Average",source:"https://www.spglobal.com/spdji/en/indices/equity/dow-jones-industrial-average/",test:"Price-weighted index: distinguish individual high-priced constituents from sector breadth."},
 {id:"SEMIS",proxy:"SMH",label:"VanEck semiconductor fund benchmark exposure",source:"https://www.vaneck.com/us/en/investments/semiconductor-etf-smh/holdings/",test:"Compare NVDA/SMH, hardware versus software and actual semiconductor order growth."}
] as const;
type Row={symbol:string;status:string;session:string|null;sourceUrl:string|null;returns:Record<string,number|null>|null};
export function indexResearchRead(rows:readonly Row[],session:string|null){
 const items=INDEX_RESEARCH.map(x=>{
  const matches=rows.filter(r=>r.symbol===x.proxy),r=matches.length===1?matches[0]:null;
  const available=!!(session&&r?.status==="INDICATIVE"&&r.session===session&&r.returns&&typeof r.sourceUrl==="string"&&r.sourceUrl.startsWith("https://")&&[1,3,5].some(n=>Number.isFinite(r.returns?.[n])));
  return {...x,session:available?session:null,priceBasis:"ETF_PROXY_ONLY",status:available?"INDICATIVE":"UNAVAILABLE",returnWindows:available?[1,3,5].filter(n=>Number.isFinite(r?.returns?.[n])):[],providerSource:available?r!.sourceUrl:null,weights:"NOT_ACQUIRED",constituentBreadth:"NOT_ACQUIRED"};
 });
 return {items,coverage:{total:items.length,available:items.filter(r=>r.status==="INDICATIVE").length},note:"Existing completed-session ETF return coverage, not official index prices, constituent weights, fund flows or whole-index breadth. Use dated index-provider factsheets and entitled measurements for separate research."};
}
