import test from "node:test";
import assert from "node:assert/strict";
import {cacheEntry,FRED_SERIES} from "../collectors/official-sources.ts";
import {compactOfficialObservations,packObservationEntry,unpackObservationValue} from "../collectors/official-observation-packing.ts";
import {mergeOfficial} from "../core/official-evidence.ts";
const now=new Date("2026-12-07T04:00:00Z"),spec=FRED_SERIES[0];
const rows=Array.from({length:100},(_,i)=>({id:spec[1],value:100+i/17,date:new Date(+now-(100-i)*86400000).toISOString().slice(0,10),publishedAt:now.toISOString(),source:"FRED fixture",url:"https://fred.stlouisfed.org/series/"+spec[0],unit:spec[2],timeBasis:"OBSERVED_BY_NOT_RELEASE_TIME"}));
test("official column packing retains every exact observation, hash and timestamp",()=>{
 const old=cacheEntry(rows,now),packed=packObservationEntry(old);
 assert.deepEqual(unpackObservationValue(packed.value),rows);
 assert.equal(packed.hash,old.hash);assert.equal(packed.checkedAt,old.checkedAt);assert.equal(packed.changedAt,old.changedAt);
 assert.ok(JSON.stringify(packed).length<JSON.stringify(old).length/3);
 const cache={version:1,entries:{[spec[0]]:old},researchPacket:{retained:true}};
 const compact=compactOfficialObservations(cache);
 assert.ok(compact.savedBytes>0);
 assert.deepEqual(mergeOfficial({}, {}, {},cache,now),mergeOfficial({}, {}, {},compact.payload,now));
 assert.equal(compactOfficialObservations(compact.payload).savedBytes,0);
});
test("different source timestamps or additional fields are not silently discarded",()=>{
 for(const changed of [{...rows[0],publishedAt:"2026-12-06T00:00:00Z"},{...rows[0],extra:1}]){
 const value=[changed,...rows.slice(1)],entry=cacheEntry(value,now);
 assert.equal(packObservationEntry(entry),entry);
 }
 const packed=packObservationEntry(cacheEntry(rows,now)).value as any;
 assert.equal(unpackObservationValue({...packed,rows:[["invalid",3]]}),null);
});
