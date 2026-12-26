import {xPhotoCandidates} from "./x-wire-visuals.ts";

// Explicit single-link lookup only. This does not expand the hosted roster,
// follow arbitrary links, use a cookie, or make a paid fallback request.
const linkPattern = /^https:\/\/x\.com\/([a-zA-Z0-9_]{1,15})\/status\/([0-9]{6,25})$/;
function parseLink(link:string){
 const m = linkPattern.exec(link);
 if(!m || m[0]!==link) throw Error("Expected canonical X status URL");
 return {handle:m[1],id:m[2]};
}
export function normalizeXLink(link:string,payload:unknown,retrievedAt:Date){
 const {handle,id}=parseLink(link);
 const envelope=payload as Record<string,any>|null;
 const p=envelope?.tweet??envelope?.status;
 const published=typeof p?.created_at==="string"?Date.parse(p.created_at):NaN;
 if(envelope?.code!==200 || !p || (p.type!==undefined && p.type!=="status")
   || p.id!==id || p.url!==link || p.author?.screen_name!==handle || p.author?.protected!==false
   || !Number.isFinite(+retrievedAt) || !Number.isFinite(published) || published>+retrievedAt
   || (p.created_timestamp!==undefined && p.created_timestamp!==published/1000)
   || p.reposted_by || p.retweeted_status || p.isPromoted || p.possibly_sensitive
   || typeof p.text!=="string" || !p.text.trim() || p.text.length>30000 || /^RT\s+@/i.test(p.text.trim()))
   throw Error("Invalid or unsupported public X post");
 return {id,handle,url:link,publishedAt:new Date(published).toISOString(),retrievedAt:retrievedAt.toISOString(),
   provider:"FxEmbed",attribution:"THIRD_PARTY_ONLY",text:p.text.trim().slice(0,300),
   visualCandidates:xPhotoCandidates(p.media?.photos,id,retrievedAt)};
}

// Bounded like the existing timeline reader. Never log provider bodies.
export async function fetchXLink(link:string,transport:typeof fetch=fetch,clock=()=>new Date()){
 const {id}=parseLink(link);
 const response=await transport("https://api.fxtwitter.com/i/status/"+id,{
   headers:{accept:"application/json"},redirect:"error",credentials:"omit",signal:AbortSignal.timeout(8000)});
 if(!response.ok || !response.body){
   await response.body?.cancel().catch(()=>{});
   throw Error("X post unavailable (HTTP "+response.status+")");
 }
 const reader=response.body.getReader(), decoder=new TextDecoder();
 let text="",bytes=0;
 try {
   for(;;){
     const {value,done}=await reader.read();
     if(done) break;
     bytes+=value.byteLength;
     if(bytes>2000000) throw Error("X response too large");
     text+=decoder.decode(value,{stream:true});
   }
   text+=decoder.decode();
 } finally {await reader.cancel().catch(()=>{});}
 let data:unknown;
 try {data=JSON.parse(text);} catch {throw Error("Invalid public X response");}
 return normalizeXLink(link,data,clock());
}
