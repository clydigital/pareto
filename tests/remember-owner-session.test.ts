import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import vm from "node:vm";
const source=readFileSync(new URL("../web/owner-market.js",import.meta.url),"utf8").replace(/^import .*;$/gm,"").replace(/\bexport (?=const |function |async function )/g,"");
const key="pareto-owner-refresh-v1",id="00000000-0000-4000-8000-000000000001",month=30*86400000;
function browser(initial:any,options:{denied?:boolean;offline?:boolean}={}){
 const storage=new Map<string,string>();if(initial)storage.set(key,JSON.stringify(initial));
 const callbacks:any={},button:any={textContent:"Sign in",addEventListener:(_n:string,fn:Function)=>{callbacks.click=fn;}},calls:string[]=[];
 const ctx=vm.createContext({Date,URL,Response,TextDecoder,AbortSignal,PROJECT:"https://example.test",PUBLIC_KEY:"public-test",Event:class{type:string;constructor(type:string){this.type=type;}},location:{href:"https://clydigital.github.io/pareto/#overview",hash:"#overview"},document:{getElementById:()=>button,addEventListener:()=>{}},window:{addEventListener:(n:string,fn:Function)=>{callbacks[n]=fn;},dispatchEvent:()=>{}},navigator:{locks:{request:async(_key:string,fn:Function)=>fn()}},localStorage:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v),removeItem:(k:string)=>storage.delete(k)},setTimeout:()=>1,clearTimeout:()=>{},fetch:async(url:string,opts:any)=>{
  calls.push(url);if(options.offline)throw Error("network");
  if(url.includes("refresh_token")){assert.equal(JSON.parse(opts.body).refresh_token,"initial-refresh");return new Response(JSON.stringify({access_token:"short-lived",refresh_token:"rotated-refresh",expires_in:3600}));}
  if(url.includes("/logout"))return new Response(null,{status:204});
  return new Response(JSON.stringify(options.denied?[]:[{revision:33,snapshot:{version:1}}]));
 }});
 vm.runInContext(source,ctx);
 return {ctx,storage,button,callbacks,calls,run:(code:string)=>vm.runInContext(code,ctx)};
}
test("remembered login restores and rotates credentials without persisting access token",async()=>{
 const b=browser({id,refreshToken:"initial-refresh",until:Date.now()+month-1000});
 b.run("initOwnerMarket()");await b.run("renewal");
 assert.equal(b.button.textContent,"Sign out");
 const record=JSON.parse(b.storage.get(key)!);assert.equal(record.refreshToken,"rotated-refresh");assert.ok(record.until>=Date.now()+month-5000);
 assert.ok(!JSON.stringify(record).includes("short-lived"));assert.equal(b.run("accessState"),"CONNECTED");
 await b.callbacks.click();assert.equal(b.storage.has(key),false);assert.equal(b.button.textContent,"Sign in");assert.ok(b.calls.some(x=>x.includes("/logout")));
});
test("expired browser record is not restored and an unauthorized owner is rejected",async()=>{
 const expired=browser({id,refreshToken:"initial-refresh",until:Date.now()-100});expired.run("initOwnerMarket()");assert.equal(expired.calls.length,0);
 const denied=browser({id,refreshToken:"initial-refresh",until:Date.now()+month-1000},{denied:true});denied.run("initOwnerMarket()");await denied.run("renewal");assert.equal(denied.storage.has(key),false);assert.equal(denied.run("accessState"),"AUTH_FAILED");
});
test("network failures retain remembered login for retry; external sign-out clears active token",async()=>{
 const offline=browser({id,refreshToken:"initial-refresh",until:Date.now()+month-1000},{offline:true});offline.run("initOwnerMarket()");await offline.run("renewal");assert.equal(offline.storage.has(key),true);assert.equal(offline.run("accessState"),"CONNECTING");
 const b=browser({id,refreshToken:"initial-refresh",until:Date.now()+month-1000});b.run("initOwnerMarket()");await b.run("renewal");b.storage.delete(key);b.callbacks.storage({key});assert.equal(b.run("token"),null);assert.equal(b.button.textContent,"Sign in");
});
