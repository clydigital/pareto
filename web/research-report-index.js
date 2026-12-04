// The public build contains this reader, never private report data.
const lanes=new Set(["MACRO","AI16","CREATOR","INVESTIGATION","EVENTS"]);
const statuses=new Set(["PARTIAL","RECOVERED","LIMITED","COMPLETE","UNAVAILABLE"]);
const bounded=(x,max)=>typeof x==="string"&&x.trim().length>0&&x.length<=max;
const marker=/^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const doc=/^https:\/\/docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{10,150}\/edit$/;
export function readReportIndex(input){
 if(!Array.isArray(input)||input.length>25)throw Error("Invalid report index");
 const seen=new Set();
 return input.map(r=>{
  if(!r||!lanes.has(r.lane)||!statuses.has(r.status)||typeof r.marker!=="string"||!marker.test(r.marker)||seen.has(r.marker)||
    typeof r.report_day!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(r.report_day)||!Number.isFinite(Date.parse(r.report_day))||
    !bounded(r.title,200)||!bounded(r.summary,1200)||!bounded(r.limitations,1200)||typeof r.report_url!=="string"||!doc.test(r.report_url))
     throw Error("Invalid report pointer");
  seen.add(r.marker);
  return {lane:r.lane,status:r.status,marker:r.marker,report_day:r.report_day,title:r.title,summary:r.summary,limitations:r.limitations,report_url:r.report_url};
 });
}
