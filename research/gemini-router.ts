/** Two explicitly authorized Google Developer API accounts. No OpenAI fallback,
 * no silent model changes, no raw errors/credentials in receipts. */
export type GeminiRoute="AM"|"FREE";
type Status="MISSING"|"ACCEPTED"|"AUTH_DENIED"|"QUOTA"|"TEMPORARY_FAILURE"|"MODEL_UNAVAILABLE"|"INVALID_REQUEST"|"NO_USABLE_OUTPUT";
type Attempt={route:GeminiRoute;status:Status};
const modelPattern=/^gemini-[a-z0-9][a-z0-9.-]{1,80}$/;
const fallback=new Set<Status>(["MISSING","AUTH_DENIED","QUOTA","TEMPORARY_FAILURE","MODEL_UNAVAILABLE"]);
export function geminiConfig(env:NodeJS.ProcessEnv=process.env){
 const am=env.GEMINI_AM_API_KEY?.trim()??"",free=env.GEMINI_FREE_API_KEY?.trim()??"";
 const model=env.GEMINI_MODEL?.trim()||"gemini-3.5-flash",backup=env.GEMINI_FREE_MODEL?.trim()||model;
 if(!modelPattern.test(model)||!modelPattern.test(backup))throw Error("Invalid Gemini model configuration");
 return [{route:"AM" as const,key:am,model},{route:"FREE" as const,key:free,model:backup}];
}
export async function generateGemini(prompt:string,options:{env?:NodeJS.ProcessEnv;transport:typeof fetch;maxOutputTokens?:number}){
 if(typeof prompt!=="string"||!prompt.trim()||prompt.length>120000)throw Error("Invalid Gemini input");
 const limit=options.maxOutputTokens??1024;
 if(!Number.isInteger(limit)||limit<1||limit>8192)throw Error("Invalid Gemini output limit");
 const attempts:Attempt[]=[],routes=geminiConfig(options.env);
 for(const r of routes){
 if(!r.key){attempts.push({route:r.route,status:"MISSING"});continue;}
 if(r.route==="FREE"&&routes[0].key===r.key&&routes[0].model===r.model)continue;
 let status:Status="TEMPORARY_FAILURE";
 try{
 const response=await options.transport("https://generativelanguage.googleapis.com/v1beta/models/"+r.model+":generateContent",{method:"POST",headers:{"x-goog-api-key":r.key,"content-type":"application/json",accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(25000),body:JSON.stringify({contents:[{role:"user",parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:limit}})});
 if(!response.ok){
 status=response.status===429?"QUOTA":response.status===401||response.status===403?"AUTH_DENIED":response.status===404?"MODEL_UNAVAILABLE":response.status>=500||response.status===408?"TEMPORARY_FAILURE":"INVALID_REQUEST";
 await response.body?.cancel().catch(()=>{});
 }else{
 const reader=response.body?.getReader();if(!reader)throw Error("Missing response");
 let size=0,body="";const decoder=new TextDecoder();
 try{while(true){const c=await reader.read();if(c.done)break;size+=c.value.byteLength;if(size>500000)throw Error("Response too large");body+=decoder.decode(c.value,{stream:true});}body+=decoder.decode();}
 finally{await reader.cancel().catch(()=>{});}
 let payload:any;try{payload=JSON.parse(body);}catch{payload=null;}
 const candidate=payload?.candidates?.[0];
 const text=Array.isArray(candidate?.content?.parts)?candidate.content.parts.filter((p:any)=>p?.thought!==true&&typeof p?.text==="string").map((p:any)=>p.text).join(""):"";
 // Refusals, blocked output, truncation and malformed content must not trigger
 // another account to bypass a content restriction or an invalid prompt.
 if(candidate?.finishReason==="STOP"&&text.trim()&&!payload?.promptFeedback?.blockReason){
 attempts.push({route:r.route,status:"ACCEPTED"});return {status:"ACCEPTED" as const,route:r.route,model:r.model,text,attempts};
 }
 status="NO_USABLE_OUTPUT";
 }
 }catch{status="TEMPORARY_FAILURE";}
 attempts.push({route:r.route,status});
 if(!fallback.has(status))break;
 }
 return {status:"UNAVAILABLE" as const,route:null,model:null,text:null,attempts};
}
