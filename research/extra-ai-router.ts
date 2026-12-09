/** Optional providers: fixed destinations, bounded requests, no credentials/raw errors in receipts. */
export type ExtraRoute="GROQ"|"OPENROUTER";
type Status="MISSING"|"ACCEPTED"|"AUTH_DENIED"|"QUOTA"|"TEMPORARY_FAILURE"|"MODEL_UNAVAILABLE"|"INVALID_REQUEST"|"NO_USABLE_OUTPUT";
export const eligibleFallback=new Set<string>(["MISSING","AUTH_DENIED","QUOTA","TEMPORARY_FAILURE","MODEL_UNAVAILABLE"]);
const routes={GROQ:{url:"https://api.groq.com/openai/v1/chat/completions",key:"GROQ_API_KEY",model:"openai/gpt-oss-20b"},OPENROUTER:{url:"https://openrouter.ai/api/v1/chat/completions",key:"OPENROUTER_API_KEY",model:"openrouter/free"}} as const;
export async function generateExtra(route:ExtraRoute,prompt:string,options:{env:NodeJS.ProcessEnv;transport:typeof fetch;maxOutputTokens?:number}){
 if(!Object.hasOwn(routes,route)||typeof prompt!=="string"||!prompt.trim()||prompt.length>115000)throw Error("Invalid provider input");
 const r=routes[route],key=options.env[r.key]?.trim(),limit=options.maxOutputTokens??1024;
 if(!Number.isInteger(limit)||limit<1||limit>8192)throw Error("Invalid output limit");
 const fail=(status:Status)=>({status,route,model:r.model,text:null,attempts:[{route,status}]});
 if(!key)return fail("MISSING");
 try{
 const response=await options.transport(r.url,{method:"POST",headers:{authorization:"Bearer "+key,"content-type":"application/json",accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(45000),body:JSON.stringify({model:r.model,messages:[{role:"user",content:prompt}],...(route==="GROQ"?{max_completion_tokens:limit}:{max_tokens:limit,provider:{data_collection:"deny",allow_fallbacks:false,max_price:{prompt:0,completion:0}}})})});
 if(!response.ok){await response.body?.cancel().catch(()=>{});const s=response.status;return fail(s===429||s===402?"QUOTA":s===401||s===403?"AUTH_DENIED":s===404?"MODEL_UNAVAILABLE":s===408||s>=500?"TEMPORARY_FAILURE":"INVALID_REQUEST");}
 const reader=response.body?.getReader();if(!reader)return fail("NO_USABLE_OUTPUT");
 let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>500000)return fail("NO_USABLE_OUTPUT");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}finally{await reader.cancel().catch(()=>{});}
 let payload:any;try{payload=JSON.parse(body);}catch{return fail("NO_USABLE_OUTPUT");}
 const c=payload?.choices?.[0],text=c?.message?.content;
 if(payload?.error||c?.finish_reason!=="stop"||c?.message?.refusal||typeof text!=="string"||!text.trim())return fail("NO_USABLE_OUTPUT");
 const model=typeof payload.model==="string"&&/^[a-zA-Z0-9._:/-]{1,150}$/.test(payload.model)?payload.model:r.model;
 return {status:"ACCEPTED" as const,route,model,text,attempts:[{route,status:"ACCEPTED"}]};
 }catch{return fail("TEMPORARY_FAILURE");}
}
