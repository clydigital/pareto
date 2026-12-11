// Official-source dated calendar bootstrap. Public release schedules only.
// Last source review: 6 December 2026 MYT (date precision).
// A schedule is not a release actual or a consensus forecast.
const checked="2026-12-05T16:00:00.000Z";
const bls="https://www.bls.gov/schedule/2026/12_sched_list.htm",fed="https://www.federalreserve.gov/newsevents/2026-december.htm",bea="https://www.bea.gov/news/schedule",census="https://www.census.gov/retail/release_schedule.html",rba="https://www.rba.gov.au/coming-up/index.html";
const seeds=[
["us-jolts-2026-10","JOLTS job openings","October 2026","US","HIGH","thousands","2026-12-01T10:00:00-05:00",bls],
["us-payrolls-2026-11","US employment situation (NFP / unemployment)","November 2026","US","HIGH","thousands","2026-12-04T08:30:00-05:00",bls],
["au-rba-2026-12","RBA policy decision","December 2026","AU","HIGH","percent","2026-12-08T14:30:00+11:00",rba],
["us-productivity-2026-q3","Productivity and costs (revised)","Q3 2026","US","MEDIUM","percent","2026-12-08T08:30:00-05:00",bls],
["us-trade-2026-10","US international trade","October 2026","US","MEDIUM","decision","2026-12-08T08:30:00-05:00",bea],
["us-fed-2026-12","FOMC rate decision and projections","December 2026","US","HIGH","percent","2026-12-09T14:00:00-05:00",fed],
["us-fed-presser-2026-12","FOMC press conference","December 2026","US","HIGH","decision","2026-12-09T14:30:00-05:00",fed],
["us-cpi-2026-11","US CPI","November 2026","US","HIGH","percent","2026-12-10T08:30:00-05:00",bls],
["us-real-earnings-2026-11","Real earnings","November 2026","US","MEDIUM","percent","2026-12-10T08:30:00-05:00",bls],
["us-ppi-2026-11","US PPI","November 2026","US","HIGH","percent","2026-12-15T08:30:00-05:00",bls],
["us-retail-2026-11","US retail sales","November 2026","US","HIGH","percent","2026-12-16T08:30:00-05:00",census],
["us-industrial-2026-11","Industrial production","November 2026","US","MEDIUM","percent","2026-12-16T09:15:00-05:00",fed],
["uk-boe-2026-12","Bank of England policy decision","December 2026","UK","HIGH","percent","2026-12-17T12:00:00+00:00","https://www.bankofengland.co.uk/monetary-policy-summary-and-minutes/2026/december-2026"],
["eu-ecb-2026-12","ECB policy decision","December 2026","EU","HIGH","percent","2026-12-17T14:15:00+01:00","https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html"],
["eu-ecb-presser-2026-12","ECB press conference","December 2026","EU","HIGH","decision","2026-12-17T14:45:00+01:00","https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html"],
["us-import-prices-2026-11","US import and export prices","November 2026","US","MEDIUM","percent","2026-12-17T08:30:00-05:00",bls],
["us-gdp-2026-q3-3","GDP third estimate","Q3 2026","US","HIGH","percent","2026-12-23T08:30:00-05:00",bea],
["us-pce-2026-11","Personal income and outlays (PCE)","November 2026","US","HIGH","percent","2026-12-23T08:30:00-05:00",bea],
["us-fed-minutes-2026-12","FOMC minutes","December 2026 meeting","US","HIGH","decision","2026-12-30T14:00:00-05:00",fed]
];
// Individually rechecked 11 December; issuer call times are not release times.
const catalystChecked="2026-12-11T09:00:00.000Z";
const catalystSeeds=[
 ["us-orcl-fy27q2-call","Oracle Q2 FY2027 earnings webcast","Fiscal Q2 FY2027 · call, results after close","US","HIGH","decision","2026-12-14T16:00:00-06:00","https://investor.oracle.com/events-and-presentations/event-details/2026/Q2-FY27-Earnings/default.aspx","exact"],
 ["us-mu-fy27q1-call","Micron Q1 FY2027 earnings webcast","Fiscal Q1 FY2027 · call","US","HIGH","decision","2026-12-17T14:30:00-07:00","https://investors.micron.com/news/press-release/2026/Micron-Technology-to-Report-Fiscal-First-Quarter-Results-on-December-17-2026/default.aspx","exact"],
 ["jp-boj-2026-12-meeting","BOJ monetary policy meeting (Dec 17–18)","December 2026 · final meeting day; decision time unconfirmed","JP","HIGH","decision","2026-12-18T00:00:00Z","https://www.boj.or.jp/en/mopo/mpmsche_minu/","date_only"],
 ["us-export-controls-2026-12-17","Senate export-control hearing — Howard Lutnick","9 AM ET listed; legacy 10 AM listing conflicts; recheck","US","HIGH","decision","2026-12-17T00:00:00Z","https://www.banking.senate.gov/hearings/oversight-of-u-s-export-controls/","date_only"]
];
export function scheduleBootstrap(now=Date.now()){
 if(now<Date.parse(checked)||now>Date.parse("2027-01-07T00:00:00Z"))return [];
 return [...seeds.map(s=>[...s,"exact",checked]),...(now>=Date.parse(catalystChecked)?catalystSeeds.map(s=>[...s,catalystChecked]):[])].map(([id,title,period,region,importance,unit,at,scheduleUrl,timeMode,scheduleCheckedAt])=>({id,title,period,region,importance,unit,scheduledAt:new Date(at).toISOString(),scheduleCheckedAt,scheduleUrl,timeMode,forecasts:[],releases:[],forecast:null,firstActual:null,latestActual:null,previous:null,surprise:null,status:Date.parse(at)>now?"UPCOMING":"AWAITING_ACTUAL",scheduleBasis:"DATED_OFFICIAL_BOOTSTRAP"})).filter(e=>Date.parse(e.scheduledAt)>=now-14*86400000&&Date.parse(e.scheduledAt)<=now+45*86400000);
}
function category(e){
 const t=typeof e.title==="string"?e.title.toLowerCase():"";
 if(/fomc press conference/.test(t))return "fed-presser";
 if(/ecb press conference/.test(t))return "ecb-presser";
 if(/ecb.*(?:policy|rate) decision/.test(t))return "ecb";
 if(/bank of england.*(?:policy|rate) decision/.test(t))return "boe";
 if(/rba.*(?:policy|rate) decision/.test(t))return "rba";
 if(/fomc minutes/.test(t))return "fed-minutes";
 if(/fomc.*(?:decision|meeting)/.test(t))return "fed";
 if(/job openings|jolts/.test(t))return "jolts";
 if(/employment situation|nonfarm payroll/.test(t))return "payroll";
 if(/consumer price index|\bcpi\b/.test(t))return "cpi";
 if(/producer price index|\bppi\b/.test(t))return "ppi";
 if(/productivity and costs/.test(t))return "productivity";
 if(/real earnings/.test(t))return "earnings";
 if(/(?:import and export|export and import) price/.test(t))return "import";
 if(/personal income and outlays/.test(t))return "pce";
 if(/international trade/.test(t))return "trade";
 if(/retail sales|retail and food services/.test(t))return "retail";
 if(/gdp.*third estimate/.test(t))return "gdp3";
 return null;
}
// Compare reference periods first to suppress superseded dates, never unrelated releases.
function referencePeriod(e){
 const text=String(e.period??"")+" "+String(e.title??"");
 const m=text.match(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d\d)\b/i);
 if(m)return m[1].toLowerCase()+" "+m[2];
 const q=text.match(/\b(?:Q([1-4])|([1-4])(?:st|nd|rd|th)\s+Quarter)\s+(20\d\d)\b/i);
 return q?"q"+(q[1]??q[2])+" "+q[3]:null;
}
function sameRelease(a,b){
 if(a.id===b.id)return true;
 if(a.region!==b.region||!category(a)||category(a)!==category(b))return false;
 const pa=referencePeriod(a),pb=referencePeriod(b);
 if(pa&&pb)return pa===pb;
 return a.scheduledAt.slice(0,10)===b.scheduledAt.slice(0,10);
}
export function mergeCalendarBootstrap(calendar,now=Date.now()){
 const events=(Array.isArray(calendar?.events)?calendar.events:[]).filter(e=>e&&typeof e.title==="string"&&Number.isFinite(Date.parse(e.scheduledAt))&&(e.scheduleBasis!=="DATED_OFFICIAL_BOOTSTRAP"||e.firstActual||Date.parse(e.scheduledAt)>=now-14*86400000&&now<=Date.parse("2027-01-07T00:00:00Z")));
 const authoritative=events.filter(e=>e.scheduleBasis!=="DATED_OFFICIAL_BOOTSTRAP");
 const retained=events.filter(e=>e.scheduleBasis!=="DATED_OFFICIAL_BOOTSTRAP"||e.firstActual||!authoritative.some(x=>sameRelease(x,e)));
 for(const e of scheduleBootstrap(now))if(!retained.some(x=>sameRelease(x,e)))retained.push(e);
 retained.sort((a,b)=>Date.parse(a.scheduledAt)-Date.parse(b.scheduledAt));
 const reclassified=retained.map(e=>({...e,status:e.firstActual?"RELEASED":Date.parse(e.scheduledAt)>now?"UPCOMING":"AWAITING_ACTUAL"}));
 return {events:reclassified,upcoming:reclassified.filter(e=>e.status==="UPCOMING"),released:reclassified.filter(e=>e.status==="RELEASED"),awaiting:reclassified.filter(e=>e.status==="AWAITING_ACTUAL")};
}
