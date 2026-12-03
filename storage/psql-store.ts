import {spawnSync} from "node:child_process";
import type {Batch} from "../jobs/collect-etfs.ts";
const hex=(v:unknown)=>Buffer.from(JSON.stringify(v),"utf8").toString("hex");
/** All data is hex encoded, not interpolated as raw SQL. A single transaction
 * records immutable candle versions and receipt; no broad service key used. */
export function persistenceSql(b:Batch):string{
 const data=hex(b);
 return `begin;
 set local statement_timeout='30s';
 create temporary table pareto_batch(payload jsonb) on commit drop;
 insert into pareto_batch values (convert_from(decode('${data}','hex'),'UTF8')::jsonb);
 insert into pareto_private.candle_versions
 select c.id,c.symbol,c.source,c.basis,c.session,c.retrieved_at,c.close,c.open,c.high,c.low,c.volume
 from pareto_batch cross join lateral jsonb_to_recordset(payload->'candles') as c(id text,symbol text,source text,basis text,session date,retrieved_at timestamptz,close numeric,open numeric,high numeric,low numeric,volume numeric)
 on conflict(id) do nothing;
 insert into pareto_private.collection_runs
 select r.id,r.as_of,r.expected_session,r.status,r.receipt
 from pareto_batch cross join lateral jsonb_to_record(payload->'run') as r(id uuid,as_of timestamptz,expected_session date,status text,receipt jsonb)
 on conflict(id) do nothing;
 do $verify$
 begin
 if exists(select 1 from pareto_batch cross join lateral jsonb_array_elements(payload->'candles') x where not exists(select 1 from pareto_private.candle_versions c where c.id=x->>'id' and to_jsonb(c)-'retrieved_at'=x-'retrieved_at')) then raise exception 'candle readback failed'; end if;
 if not exists(select 1 from pareto_batch cross join pareto_private.collection_runs r where r.id=(payload->'run'->>'id')::uuid and r.receipt=payload->'run'->'receipt' and r.as_of=(payload->'run'->>'as_of')::timestamptz and r.expected_session=(payload->'run'->>'expected_session')::date and r.status=payload->'run'->>'status') then raise exception 'run readback failed'; end if;
 end $verify$;
 commit;`;
}
export function persist(b:Batch,env=process.env){
 for(const k of ["PGHOST","PGDATABASE","PGUSER","PGPASSWORD"])if(!env[k])throw Error("Scoped database credential missing");
 if(env.PGSSLMODE!=="verify-full"&&!(env.PARETO_LOCAL_TEST==="1"&&env.PGHOST==="127.0.0.1"))throw Error("Verified TLS required");
 const r=spawnSync("psql",["-X","-q","-v","ON_ERROR_STOP=1"],{input:persistenceSql(b),encoding:"utf8",env,timeout:45000,maxBuffer:65536});
 if(r.error||r.status!==0)throw Error("Private database write or readback failed");
}
