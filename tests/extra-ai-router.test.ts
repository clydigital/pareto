import test from "node:test";import assert from "node:assert/strict";
import {generateExtra} from "../research/extra-ai-router.ts";
import {providerCheck} from "../runtime/provider-check.ts";
const env={GROQ_API_KEY:"fixture-groq",OPENROUTER_API_KEY:"fixture-openrouter",PARETO_PILOT_APPROVED:"yes"};
const ok=()=>new Response(JSON.stringify({model:"fixture/model",choices:[{finish_reason:"stop",message:{content:"OK"}}]}));
test("both providers probed independently; fixed endpoints, free OpenRouter and safe receipts",async()=>{
 const calls:any[]=[];const f=(async(url,init)=>{calls.push({url,auth:new Headers(init?.headers).get("authorization"),body:JSON.parse(String(init?.body))});return ok();}) as typeof fetch;
 const r=await providerCheck("ai-probe",env,f);assert.deepEqual(r.checks.map(x=>x.status),["ACCEPTED","ACCEPTED"]);assert.equal(calls[0].url,"https://api.groq.com/openai/v1/chat/completions");assert.equal(calls[1].url,"https://openrouter.ai/api/v1/chat/completions");assert.equal(calls[1].body.model,"openrouter/free");assert.equal(calls[1].body.provider.max_price.prompt,0);assert.equal(calls[1].body.provider.data_collection,"deny");assert.ok(!JSON.stringify(r).includes("fixture-groq"));assert.ok(!JSON.stringify(r).includes('"text"'));
});
test("missing key, denied, quota, refusal and truncated responses fail closed",async()=>{
 let n=0;const f=(async()=>{n++;return ok();}) as typeof fetch;assert.equal((await generateExtra("GROQ","x",{env:{},transport:f})).status,"MISSING");assert.equal(n,0);
 for(const [code,status] of [[401,"AUTH_DENIED"],[429,"QUOTA"],[404,"MODEL_UNAVAILABLE"],[400,"INVALID_REQUEST"]] as const){const bad=(async()=>new Response("secret",{status:code})) as typeof fetch;assert.equal((await generateExtra("GROQ","x",{env,transport:bad})).status,status);}
 const truncated=(async()=>new Response(JSON.stringify({choices:[{finish_reason:"length",message:{content:"partial"}}]}))) as typeof fetch;assert.equal((await generateExtra("OPENROUTER","x",{env,transport:truncated})).status,"NO_USABLE_OUTPUT");
 await assert.rejects(providerCheck("ai-probe",{},f));
});
