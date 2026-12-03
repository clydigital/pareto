import test from "node:test";
import assert from "node:assert/strict";
import {lastBandExit,type ExitPosition} from "../core/ema-last-band-exit.ts";
const read=(p:ExitPosition[])=>(i:number)=>({position:p[i],asOf:String(i)});
test("last actual exit survives re-entry; no guessed initial exit",()=>{
 assert.deepEqual(lastBandExit(4,read(["inside","above","above","inside"]),()=>true),{direction:"up",asOf:"1"});
 assert.equal(lastBandExit(3,read(["above","above","inside"]),()=>true),null);
});
test("gap stops exit reconstruction",()=>{
 assert.equal(lastBandExit(3,read(["inside","below","inside"]), (a,b)=>b!==2),null);
});
