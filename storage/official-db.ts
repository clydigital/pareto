import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export type Lease={lease:string;revision:number;payload:Record<string,unknown>};
export function databaseEnv(env:NodeJS.ProcessEnv,local=false){
 if(local&&env.PARETO_LOCAL_TEST==="1"&&env.PGHOST==="127.0.0.1"&&env.PGDATABASE==="pareto_test")return env;
 const host=env.PARETO_DB_HOST??"",user=env.PARETO_DB_USER??"",password=env.PARETO_DB_PASSWORD??"";
 if(!/^[a-z0-9-]+\.pooler\.supabase\.com$/.test(host)||!/^pareto_research_(worker|reader)\.[a-z0-9]{20}$/.test(user)||!password)throw Error("Scoped session-pooler credentials required");
 if(!env.PARETO_DB_CA_FILE)throw Error("Database CA file required");
 // Do not pass provider keys or arbitrary libpq environment options to psql.
 return {PATH:env.PATH,SystemRoot:env.SystemRoot,PGHOST:host,PGPORT:"5432",PGDATABASE:"postgres",PGUSER:user,PGPASSWORD:password,PGSSLMODE:"verify-full",PGSSLROOTCERT:env.PARETO_DB_CA_FILE,PGCONNECT_TIMEOUT:"10",PGAPPNAME:"pareto-official-cache"};
}
export function sql(q:string,env:NodeJS.ProcessEnv){
 const r=spawnSync("psql",["-X","-qAt","-v","ON_ERROR_STOP=1"],{input:q,env,encoding:"utf8",timeout:45000,maxBuffer:8_000_000});
 if(r.error||r.status!==0)throw Error("Private database operation failed");
 return r.stdout.trim();
}
export function acquire(env:NodeJS.ProcessEnv):Lease|null{
 const id=randomUUID();
 // DB clock controls both cooldown and lease. Reserve attempt before any requests.
 const r=sql(`update pareto_research_private.official_cache set lease='${id}'::uuid,lease_until=now()+interval '15 minutes',last_attempt_at=now() where singleton and (lease_until is null or lease_until<now()) and (last_attempt_at is null or last_attempt_at<=now()-interval '6 hours') returning json_build_object('lease',lease,'revision',revision,'payload',payload);`,env);
 if(!r)return null;
 const v=JSON.parse(r);if(v.lease!==id||!Number.isSafeInteger(v.revision)||!v.payload||typeof v.payload!=="object"||Array.isArray(v.payload))throw Error("Invalid cache lease");return v;
}
export function commitCache(env:NodeJS.ProcessEnv,lease:Lease,payload:unknown){
 if(!uuid.test(lease.lease)||!Number.isSafeInteger(lease.revision)||lease.revision<0)throw Error("Invalid lease");
 const body=JSON.stringify(payload);if(!body||Buffer.byteLength(body)>2_000_000)throw Error("Cache exceeds limit");
 const hex=Buffer.from(body).toString("hex");
 // Fencing prevents a stale or expired worker overwriting newer state.
 const r=sql(`update pareto_research_private.official_cache set payload=convert_from(decode('${hex}','hex'),'UTF8')::jsonb,revision=revision+1,committed_at=now(),lease=null,lease_until=null where singleton and lease='${lease.lease}'::uuid and revision=${lease.revision} and lease_until>now() returning revision;`,env);
 if(r!==String(lease.revision+1))throw Error("Cache commit rejected");
 const verified=sql(`select count(*) from pareto_research_private.official_cache where singleton and revision=${lease.revision+1} and payload=convert_from(decode('${hex}','hex'),'UTF8')::jsonb;`,env);
 if(verified!=="1")throw Error("Cache readback failed");
 return lease.revision+1;
}
export function readCache(env:NodeJS.ProcessEnv){const s=sql("select json_build_object('revision',revision,'payload',payload,'committedAt',committed_at) from pareto_research_private.official_cache where singleton;",env);const r=JSON.parse(s);if(!Number.isSafeInteger(r.revision)||!r.payload||typeof r.payload!=="object"||Array.isArray(r.payload))throw Error("Invalid stored cache");return r;}
