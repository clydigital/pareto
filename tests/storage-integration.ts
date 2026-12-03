import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {collect} from "../jobs/collect-etfs.ts";
import {persist} from "../storage/psql-store.ts";
// Isolated CI-only instance; never permit this script against a remote host.
assert.equal(process.env.PGHOST,"127.0.0.1");
assert.equal(process.env.PARETO_LOCAL_TEST,"1");
assert.equal(process.env.PGDATABASE,"pareto_test");
const admin={...process.env};
const worker={...admin,PGUSER:"pareto_test_worker",PGPASSWORD:"local_fixture_only"};
const reader={...admin,PGUSER:"pareto_test_reader",PGPASSWORD:"local_fixture_only"};
const anon={...admin,PGUSER:"pareto_test_anon",PGPASSWORD:"local_fixture_only"};
function sql(q:string,env=admin,expected=true){
 const r=spawnSync("psql",["-X","-qAt","-v","ON_ERROR_STOP=1"],{input:q,env,encoding:"utf8",timeout:45000});
 assert.equal(r.status===0,expected,expected?"SQL fixture failed: "+r.stderr:"Expected access denial");
 return r.stdout.trim();
}
sql(readFileSync(new URL("../storage/private-store.sql",import.meta.url),"utf8"));
sql("create role pareto_test_worker login password 'local_fixture_only' in role pareto_ingest; create role pareto_test_reader login password 'local_fixture_only' in role pareto_reader; create role pareto_test_anon login password 'local_fixture_only';");
const now=new Date("2026-11-28T01:00:00Z"),dates=["19","20","23","24","25","27"];
let close=105;
const transport=(async()=>new Response(JSON.stringify({chart:{error:null,result:[{meta:{symbol:"SPY",currency:"USD",instrumentType:"ETF",exchangeTimezoneName:"America/New_York"},timestamp:dates.map(d=>Date.parse("2026-11-"+d+"T14:30:00Z")/1000),indicators:{quote:[{close:[100,101,102,103,104,close]}]}}]}}))) as typeof fetch;
const a=await collect(["SPY"],now,transport);
persist(a,worker);persist(a,worker);
assert.equal(sql("select count(*) from pareto_private.candle_versions",reader),"6");
assert.equal(sql("select count(*) from pareto_private.collection_runs",reader),"1");
close=106;const b=await collect(["SPY"],now,transport);persist(b,worker);
assert.equal(sql("select count(*) from pareto_private.candle_versions",reader),"7");
assert.equal(sql("select count(*) from pareto_private.collection_runs",reader),"2");
const tampered=structuredClone(a);tampered.run.receipt.requested=["QQQ"];
assert.throws(()=>persist(tampered,worker),/readback failed/);
assert.equal(sql("select count(*) from pareto_private.collection_runs",reader),"2");
sql("delete from pareto_private.candle_versions",worker,false);
sql("insert into pareto_private.collection_runs select * from pareto_private.collection_runs",reader,false);
sql("select * from pareto_private.collection_runs",anon,false);
console.log("Isolated storage integration: dedupe, correction, readback, rollback and permission tests passed");

import {acquire,commitCache,readCache} from "../storage/official-db.ts";
sql(readFileSync(new URL("../storage/official-cache.sql",import.meta.url),"utf8"));
sql("grant pareto_research_worker to pareto_test_worker; grant pareto_research_reader to pareto_test_reader;");
const lease=acquire(worker)!;assert.ok(lease);assert.equal(acquire(worker),null);assert.equal(commitCache(worker,lease,{version:1,entries:{}}),1);assert.equal(readCache(reader).revision,1);assert.throws(()=>commitCache(worker,lease,{version:1,entries:{bad:true}}));assert.equal(acquire(worker),null);
sql("delete from pareto_research_private.official_cache",worker,false);
sql("update pareto_research_private.official_cache set revision=5",reader,false);
sql("select * from pareto_research_private.official_cache",anon,false);
console.log("Persistent official cache: cooldown, fenced commit, readback, read-only and denied access passed");
