const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const good=new Set(["CACHED","UPDATED","UNCHANGED","ACQUIRED"]);
const policy=new Set(["RIGHTS_UNCONFIRMED","CONTACT_REQUIRED","NOT_APPROVED"]);
export function collectionHealth(official:unknown,market:unknown,now:Date){
 const a=obj(official),b=obj(market);
 const rows=(lane:string,r:Record<string,any>)=>(Array.isArray(r.results)?r.results:[]).slice(0,100).flatMap((x:unknown)=>{const v=obj(x);return typeof v.id==="string"&&v.id.length<=100&&typeof v.status==="string"&&/^[A-Z_]+$/.test(v.status)?[{key:lane+" / "+v.id,status:v.status}]:[];});
 const results=[...rows("Official",a),...rows("Market",b)];
 const recovered=results.filter(x=>good.has(x.status)).length;
 const restricted=results.filter(x=>policy.has(x.status)).length;
 const missing=results.length-recovered-restricted;
 const marketState=typeof b.status==="string"&&/^[A-Z_]+$/.test(b.status)?b.status:"NOT_RUN";
 const status=recovered===0?"NO_USABLE_ACQUISITION":missing>0||restricted>0||["NO_NEW_DATA","SIZE_LIMIT_RETAINED","FAILED"].includes(marketState)?"PARTIAL":"ACQUIRED_OR_CACHED";
 return {finishedAt:now.toISOString(),status,results,recovered,restricted,missing,marketState,research:"Acquisition receipt only; no model research or coverage guarantee."};
}
