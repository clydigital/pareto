import test from "node:test";
import assert from "node:assert/strict";
import {bursaPersonalHistory,bursaWindow} from "../collectors/eodhd-bursa-personal.ts";
const now=new Date("2026-12-12T01:00:00Z");
const window=bursaWindow(now);
const bars=Array.from({length:365},(_,i)=>new Date(Date.parse(window.from)+i*86400000)).filter(d=>d.getUTCDay()!==0&&d.getUTCDay()!==6).map((d,i)=>{const p=10+i*.01+Math.sin(i/4)*.4;return {date:d.toISOString().slice(0,10),open:p,high:p+1,low:p-1,close:p,adjusted_close:p*.8,volume:1000};});
test("Bursa uses only adjusted close in D/W technical context, preserves raw quote separately",()=>{
 const x=bursaPersonalHistory("5347.KLSE",bars,now)!;
 assert.equal(x.scope,"PERSONAL_ONLY");assert.equal(x.calendar,"UNVERIFIED");assert.equal(x.rawClose,bars.at(-1)!.close);assert.equal(x.adjustedClose,bars.at(-1)!.adjusted_close);
 assert.equal(x.frames[0].bands[0].warmup,"READY");assert.equal(x.frames[0].bands[2].warmup,"SHORT_WARMUP");assert.equal(x.frames[1].bands[0].warmup,"SHORT_WARMUP");
 assert.equal(x.frames[0].qualification,"CALENDAR_UNVERIFIED");assert.ok(x.frames[0].bands[0].ema!<x.rawClose);
 assert.ok(x.frames[0].stochRsiD!==null&&x.frames[0].stochRsiD>=0&&x.frames[0].stochRsiD<=100);
 assert.ok(x.frames[1].asOf!<"2026-12-07");
});
test("Bursa model rejects wrong listing, incomplete current day, duplicates and large gaps",()=>{
 assert.equal(bursaPersonalHistory("9999.KLSE",bars,now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars,{...bars.at(-1)!,date:window.today}],now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars,bars.at(-1)!],now),null);
 assert.equal(bursaPersonalHistory("5347.KLSE",[...bars.slice(0,20),...bars.slice(30)],now),null);
 const short=bursaPersonalHistory("6742.KLSE",bars.slice(-150),now)!;
 assert.equal(short.frames[0].bands[1].warmup,"SHORT_WARMUP");assert.equal(short.frames[0].bands[3].warmup,"INSUFFICIENT");
});
