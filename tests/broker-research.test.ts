import test from "node:test";import assert from "node:assert/strict";import {parseBiquoteTechnical,brokerResearch} from "../web/biquote-public.js";
const now=Date.parse("2026-12-06T00:00:00Z");
function fixture(symbol:string,shift=0){
 const bars=Array.from({length:300},(_,i)=>{const close=100+i*.03+Math.sin(i/4),at=now-(300-i)*86400000+shift;return {openTime:new Date(at).toISOString(),open:close,high:close+.1,low:close-.1,close,isOpen:false};});
 return {symbol,status:"READABLE",label:symbol,result:parseBiquoteTechnical({symbol,interval:"1d",bars},symbol,now)};
}
test("same exact broker buckets can be compared without a new fetch",()=>{const a=fixture("USTEC"),b=fixture("US500"),r=brokerResearch({entries:[a,b]},now);assert.equal(r.relationships[0].windows.length,3);assert.equal(r.relationships[0].windows[2].gap,0);assert.equal(r.valid,2);});
test("different open times, retained or stale data cannot qualify matched comparisons",()=>{const a=fixture("USTEC"),b=fixture("US500",3600000);assert.equal(brokerResearch({entries:[a,b]},now).relationships[0].windows.length,0);assert.equal(brokerResearch({entries:[a,{...fixture("US500"),status:"RETAINED"}]},now).relationships[0].windows.length,0);assert.equal(brokerResearch({entries:[a,fixture("US500")]},now+10*86400000).valid,0);});
test("broker indicators and events retain source date, no short-warmup band trigger",()=>{const a=fixture("US500");assert.ok(a.result.events.every(x=>x.asOf===a.result.asOf));assert.ok(a.result.events.every(x=>x.period!==100&&x.period!==200));assert.equal(a.result.windowDates[5]?.length,6);});
