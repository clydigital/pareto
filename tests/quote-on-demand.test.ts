import test from "node:test";import assert from "node:assert/strict";import {handleQuote} from "../storage/quote-on-demand.ts";
const now=new Date("2026-12-04T18:00:00Z"),base={SUPABASE_ANON_KEY:"public-fixture",SUPABASE_SERVICE_ROLE_KEY:"server-fixture",TWELVE_DATA_API_KEY:"provider-fixture",ISAHAM_API_KEY:"my-fixture"};
const request=(body:unknown,auth="Bearer a.b.c",origin="https://clydigital.github.io")=>new Request("https://qdtlrfgxpsnxajiptrno.supabase.co/functions/v1/pareto-quote",{method:"POST",headers:{authorization:auth,origin,"content-type":"application/json"},body:JSON.stringify(body)});
const env=(k:string)=>(base as Record<string,string>)[k];
const reply=(x:unknown,status=200)=>new Response(JSON.stringify(x),{status});
function transport(calls:string[],opts:{owner?:boolean;budget?:string;remaining?:number}={}):typeof fetch{return (async(url:URL|string,init:RequestInit)=>{
 const u=new URL(String(url));calls.push(u.hostname+u.pathname);
 if(u.pathname==="/auth/v1/user")return reply({id:"11111111-1111-4111-8111-111111111111"});
 if(u.pathname.includes("/pareto_dashboard_snapshot"))return reply(opts.owner===false?[]:[{revision:5}]);
 if(u.pathname.includes("/pareto_quote_reserve"))return reply({status:opts.budget??"RESERVED",remaining:2});
 if(u.hostname==="api.twelvedata.com")return reply({symbol:"SPY",currency:"USD",mic_code:"ARCX",close:"700",last_quote_at:+now/1000-60,is_market_open:true});
 if(u.pathname==="/v1/account/usage")return reply({status:"success",data:{credits_remaining:opts.remaining??100}});
 if(u.pathname==="/v1/stocks/quote")return reply({status:"success",data:{symbol:"5183",currency:"MYR",last_price:1.75,last_updated_timestamp:"2026-12-04T17:00:00+08:00"}});
 throw Error("Unexpected transport");
}) as typeof fetch;}
test("deny wrong origin, absent token and unauthorized owner before quota or provider calls",async()=>{
 const calls:string[]=[];let r=await handleQuote(request({market:"US",symbol:"SPY"},"Bearer a.b.c","https://evil.invalid"),env,transport(calls),()=>now);assert.equal(r.status,403);assert.equal(calls.length,0);
 r=await handleQuote(request({market:"US",symbol:"SPY"},""),env,transport(calls),()=>now);assert.equal(r.status,401);assert.equal(calls.length,0);
 r=await handleQuote(request({market:"US",symbol:"SPY"}),env,transport(calls,{owner:false}),()=>now);assert.equal(r.status,403);assert.equal(calls.length,2);
});
test("exact identity, missing credential and quota denial prevent provider spend",async()=>{
 let calls:string[]=[];let r=await handleQuote(request({market:"US",symbol:"PRIVATE"}),env,transport(calls),()=>now);assert.equal(r.status,400);assert.equal(calls.length,2);
 calls=[];r=await handleQuote(request({market:"US",symbol:"SPY"}),k=>k.includes("TWELVE")?undefined:env(k),transport(calls),()=>now);assert.equal((await r.json()).status,"NO_CREDENTIAL");assert.equal(calls.length,2);
 calls=[];r=await handleQuote(request({market:"US",symbol:"SPY"}),env,transport(calls,{budget:"QUOTA_LIMIT"}),()=>now);assert.equal((await r.json()).status,"QUOTA_LIMIT");assert.equal(calls.length,3);
});
test("one US provider call only after owner and reservation; timestamp and currency explicit",async()=>{
 const calls:string[]=[],r=await handleQuote(request({market:"US",symbol:"SPY"}),env,transport(calls),()=>now),v=await r.json();assert.equal(v.status,"OBSERVATION");assert.equal(v.price,700);assert.equal(v.currency,"USD");assert.equal(calls.length,4);assert.ok(!JSON.stringify(v).includes("fixture"));
});
test("iSaham free balance guard and batch timestamp",async()=>{
 let calls:string[]=[];let r=await handleQuote(request({market:"MY",symbol:"5183"}),env,transport(calls,{remaining:50}),()=>now);assert.equal((await r.json()).status,"PROVIDER_QUOTA_OR_UNAVAILABLE");assert.equal(calls.length,4);
 calls=[];r=await handleQuote(request({market:"MY",symbol:"5183"}),env,transport(calls),()=>now);const v=await r.json();assert.equal(v.status,"OBSERVATION");assert.equal(v.currency,"MYR");assert.match(v.timeBasis,/batch/);assert.equal(calls.length,5);
});

test("iSaham retirement blocks quota reservation and upstream calls at MYT cutoff",async()=>{
 const calls:string[]=[],r=await handleQuote(request({market:"MY",symbol:"5347"}),env,transport(calls),()=>new Date("2027-01-06T00:00:00+08:00"));
 assert.equal((await r.json()).status,"ENDPOINT_RETIRED");assert.equal(calls.length,2);
});
