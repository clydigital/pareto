const obj=(x:unknown):Record<string,any>=>x&&typeof x==="object"&&!Array.isArray(x)?x as Record<string,any>:{};
const uuid=(x:unknown):x is string=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const s=(x:unknown,max:number)=>typeof x==="string"?x.trim().slice(0,max):"";
export function priorTheses(input:unknown,now:Date){
 if(!Array.isArray(input)||input.length>300)return [];
 const latest=new Map<string,any>();
 for(const raw of input){
 const r=obj(raw),at=Date.parse(r.asOf);
 if(!uuid(r.id)||!uuid(r.storyId)||!Number.isSafeInteger(r.version)||r.version<1||!Number.isFinite(at)||at>+now||!s(r.thesis,500)||!s(r.question,300))continue;
 const old=latest.get(r.storyId);if(!old||at>Date.parse(old.asOf)||at===Date.parse(old.asOf)&&r.version>old.version)latest.set(r.storyId,r);
 }
 return [...latest.values()].filter(r=>r.status!=="archived").sort((a,b)=>Date.parse(b.asOf)-Date.parse(a.asOf)).slice(0,30).map(r=>({
 id:r.storyId,question:s(r.question,300),
 priorView:("Historical Bluebelly version "+r.version+" ("+new Date(r.asOf).toISOString()+", "+s(r.status,40)+"); not a current judgment: "+s(r.thesis,430)).slice(0,600),
 nextTest:("Confirm: "+(s(r.confirmation,125)||"not specified")+"; invalidate: "+(s(r.invalidation,125)||"not specified")).slice(0,300)
 }));
}
