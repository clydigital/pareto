import {verifyOidc,ISSUER} from "./oidc-auth.ts";
const PROJECT="https://qdtlrfgxpsnxajiptrno.supabase.co";
let cached:{at:number;keys:JsonWebKey[]}|null=null;
async function bounded(r:Response,max:number){const reader=r.body?.getReader();if(!reader)throw Error("No body");let n=0,s="";const d=new TextDecoder();try{while(true){const a=await reader.read();if(a.done)break;n+=a.value.length;if(n>max)throw Error("Too large");s+=d.decode(a.value,{stream:true});}return s+d.decode();}finally{await reader.cancel().catch(()=>{});}}
async function jwks(){if(cached&&Date.now()-cached.at<300000)return cached.keys;const r=await fetch(ISSUER+"/.well-known/jwks",{redirect:"error",signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error("JWKS unavailable");const d=JSON.parse(await bounded(r,100000));if(!Array.isArray(d.keys)||d.keys.length>30)throw Error("Invalid JWKS");cached={at:Date.now(),keys:d.keys};return cached.keys;}
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store","x-content-type-options":"nosniff"}});
Deno.serve(async req=>{
 try{
 if(req.method!=="POST")return reply(405,{status:"DENIED"});
 const token=req.headers.get("authorization")?.match(/^Bearer ([A-Za-z0-9_.-]+)$/)?.[1];
 if(!token||!await verifyOidc(token,jwks))return reply(401,{status:"DENIED"});
 const body=JSON.parse(await bounded(new Response(req.body),10500000));
 const op=body?.op;
 if(!["check","acquire","commit","commit_dashboard","creator_refresh","acquire_lanes","thesis_refresh","research_context","acquire_seed","acquire_x","commit_x","bursa_reserve","bursa_commit","bursa_check"].includes(op))return reply(400,{status:"INVALID"});
 if((op==="commit"||op==="commit_dashboard")&&(!/^[0-9a-f-]{36}$/.test(body.lease??"")||!Number.isSafeInteger(body.revision)||body.revision<0||!body.payload||typeof body.payload!=="object"||Array.isArray(body.payload)))return reply(400,{status:"INVALID"});
 const key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!key)return reply(503,{status:"UNAVAILABLE"});
 if(op==="commit_dashboard"&&(!body.snapshot||typeof body.snapshot!=="object"||Array.isArray(body.snapshot)))return reply(400,{status:"INVALID"});
 if(op==="acquire_lanes"&&typeof body.market!=="boolean")return reply(400,{status:"INVALID"});
 if(op==="commit_x"&&(!/^[0-9a-f-]{36}$/.test(body.lease??"")||!Number.isSafeInteger(body.revision)||body.revision<0||!body.xHosted||typeof body.xHosted!=="object"||Array.isArray(body.xHosted)||!body.xWire||typeof body.xWire!=="object"||Array.isArray(body.xWire)))return reply(400,{status:"INVALID"});
 if(op==="bursa_commit"&&(!/^[0-9a-f-]{36}$/.test(body.lease??"")||!Array.isArray(body.rows)||body.rows.length>3||new TextEncoder().encode(JSON.stringify(body.rows)).length>480000))return reply(400,{status:"INVALID"});
 const params=op==="bursa_commit"?{p_lease:body.lease,p_rows:body.rows}:op==="commit_x"?{p_lease:body.lease,p_revision:body.revision,p_x_hosted:body.xHosted,p_x_wire:body.xWire}:op==="acquire_lanes"?{p_market:body.market}:op==="commit"||op==="commit_dashboard"?{p_lease:body.lease,p_revision:body.revision,p_payload:body.payload,...(op==="commit_dashboard"?{p_snapshot:body.snapshot}:{})}:{};
 const r=await fetch(PROJECT+"/rest/v1/rpc/pareto_cache_"+op,{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},body:JSON.stringify(params),redirect:"error",signal:AbortSignal.timeout(op==="commit_dashboard"?40000:12000)});
 if(!r.ok){await r.body?.cancel().catch(()=>{});return reply(409,{status:"UNAVAILABLE"});}
 return reply(200,JSON.parse(await bounded(r,8500000)));
 }catch{return reply(503,{status:"UNAVAILABLE"});}
});
