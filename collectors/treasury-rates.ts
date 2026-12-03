import {parseNominal} from "../core/macro-conditions.ts";
export async function fetchTreasuryRates(key:string,transport:typeof fetch,clock=()=>new Date()){
 if(!key.trim())throw Error("Provider key required");
 const now=clock(),url=new URL("https://financialmodelingprep.com/stable/treasury-rates");
 url.searchParams.set("from",new Date(+now-20*86400000).toISOString().slice(0,10));url.searchParams.set("to",now.toISOString().slice(0,10));url.searchParams.set("apikey",key);
 let res:Response;try{res=await transport(url,{redirect:"error",headers:{accept:"application/json"},signal:AbortSignal.timeout(10000)});}catch{throw Error("Treasury request unavailable");}
 if(!res.ok)throw Error("Treasury provider unavailable");const reader=res.body?.getReader();if(!reader)throw Error("Missing response");let bytes=0,body="";const decoder=new TextDecoder();
 try{while(true){const x=await reader.read();if(x.done)break;bytes+=x.value.byteLength;if(bytes>200000)throw Error("Oversized response");body+=decoder.decode(x.value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 let payload:unknown;try{payload=JSON.parse(body);}catch{throw Error("Invalid Treasury response");}
 const retrieved=clock(),record={provider:"FMP",retrievedAt:retrieved.toISOString(),payload};
 if(!parseNominal(record,retrieved)?.rows.length)throw Error("Invalid Treasury rates");return record;
}
