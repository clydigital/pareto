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

sql("create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema auth to authenticated; insert into auth.users values('11111111-1111-4111-8111-111111111111');");
sql(readFileSync(new URL("../storage/official-cache-oidc.sql",import.meta.url),"utf8"));
sql(readFileSync(new URL("../storage/collection-recovery-check.sql",import.meta.url),"utf8"));
const recoveryCheck=JSON.parse(sql("set role service_role;select public.pareto_cache_check();"));
assert.equal(recoveryCheck.status,"CONNECTED");
assert.equal(recoveryCheck.recovery.version,1);
assert.equal(recoveryCheck.recovery.marketAcquiredAt,null);
assert.equal(recoveryCheck.recovery.lastRecoveryTarget,null);
sql("set role anon;select public.pareto_cache_check();",admin,false);
sql("set role authenticated;select public.pareto_cache_check();",admin,false);

sql(readFileSync(new URL("../storage/dashboard-snapshot.sql",import.meta.url),"utf8"));
assert.equal(sql("set role authenticated;select count(*) from public.pareto_dashboard_snapshot;"),"0");
sql("set role anon;select * from public.pareto_dashboard_snapshot;",admin,false);
sql("update public.pareto_dashboard_snapshot set owner_id='11111111-1111-4111-8111-111111111111';");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_dashboard_snapshot;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select count(*) from public.pareto_dashboard_snapshot;"),"1");
sql("set role authenticated;update public.pareto_dashboard_snapshot set revision=9;",admin,false);
sql("set role service_role;update public.pareto_dashboard_snapshot set owner_id=null;",admin,false);
sql("update pareto_research_private.official_cache set last_attempt_at=null;");
const lease2=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire();"));
const payload2={version:1,entries:{}},snapshot2={version:1,hostedScope:"OFFICIAL_ONLY",generatedAt:"2026-12-04T00:00:00.000Z",portfolio:{items:[]},brain:null};
sql("set role service_role;select public.pareto_cache_commit_dashboard('"+lease2.lease+"',"+lease2.revision+",'"+JSON.stringify(payload2)+"','{}');",admin,false);
assert.equal(sql("select revision from pareto_research_private.official_cache;"),"1");
sql("set role service_role;select public.pareto_cache_commit_dashboard('"+lease2.lease+"',"+lease2.revision+",'"+JSON.stringify(payload2)+"','"+JSON.stringify(snapshot2)+"');");
assert.equal(sql("select revision from public.pareto_dashboard_snapshot;"),"2");
assert.equal(sql("select revision from pareto_research_private.official_cache;"),"2");
console.log("Owner-only snapshot: default denial, cross-owner denial, no owner reassignment, atomic commit passed");

sql(readFileSync(new URL("../storage/dashboard-market-scope.sql",import.meta.url),"utf8"));
assert.equal(sql("select (proconfig @> array[\'statement_timeout=30s\'])::text from pg_proc where oid=\'public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb)\'::regprocedure;"),"true");
assert.equal(sql("select has_function_privilege(\'anon\',\'public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb)\',\'EXECUTE\')::text;"),"false");
sql("update pareto_research_private.official_cache set last_attempt_at=null;");
const lease3=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire();"));
const snapshot3={...snapshot2,hostedScope:"MARKET_AND_OFFICIAL"};
sql("set role service_role;select public.pareto_cache_commit_dashboard('"+lease3.lease+"',"+lease3.revision+",'"+JSON.stringify(payload2)+"','"+JSON.stringify(snapshot3)+"');");
assert.equal(sql("select revision from public.pareto_dashboard_snapshot;"),"3");

sql("create table public.research_intake_items(external_id text,publisher text,title text,url text,item_type text,published_at timestamptz,created_at timestamptz,updated_at timestamptz,transcript_retrieved_at timestamptz,transcript_interpreted_at timestamptz,recontextualized_summary text,creator_logic text,transcript_job_status text,transcript_status text,video_review_status text,transcript_evidence_id uuid); grant select on public.research_intake_items to service_role; insert into public.research_intake_items values ('abcdefghijk','StockedUp','Fixture','https://www.youtube.com/watch?v=abcdefghijk','video',now()-interval '2 days',now()-interval '1 day',now(),now()-interval '1 day',now()-interval '1 hour','A reviewed transcript-derived summary for fixture purposes','A source-derived interpretation','completed','ready','reviewed',gen_random_uuid()),('ABCDEFGHIJK','FX Evolution','Pending','https://www.youtube.com/watch?v=ABCDEFGHIJK','video',now()-interval '2 days',now()-interval '1 day',now(),null,null,'Not reviewed','Do not reveal pending claims','retryable','missing',null,null);");
sql(readFileSync(new URL("../storage/shared-creator-feed.sql",import.meta.url),"utf8"));
const creatorResult=JSON.parse(sql("set role service_role;select public.pareto_cache_creator_refresh();"));assert.equal(creatorResult.reviewed,1);assert.equal(creatorResult.records,2);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_creator_feed;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select jsonb_array_length(records) from public.pareto_creator_feed;"),"2");
sql("set role anon;select * from public.pareto_creator_feed;",admin,false);
sql("set role authenticated;select public.pareto_cache_creator_refresh();",admin,false);
assert.equal(sql("select count(*) from public.pareto_creator_feed f cross join lateral jsonb_array_elements(f.records) r where r->>'transcriptStatus'='UNAVAILABLE' and r->'claims'='[]'::jsonb;"),"1");

sql(readFileSync(new URL("../storage/market-lane-lease.sql",import.meta.url),"utf8"));
const beforeOfficial=sql("select last_attempt_at::text from pareto_research_private.official_cache;");
const marketLease=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_lanes(true);"));assert.equal(marketLease.officialDue,false);assert.equal(marketLease.marketDue,true);
assert.equal(sql("select last_attempt_at::text from pareto_research_private.official_cache;"),beforeOfficial);
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_lanes(true);")).reason,"LEASE");
sql("set role service_role;select public.pareto_cache_commit_dashboard('"+marketLease.lease+"',"+marketLease.revision+",'"+JSON.stringify(payload2)+"','"+JSON.stringify(snapshot3)+"');");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_lanes(true);")).reason,"NOT_DUE_OR_BUDGET");
sql("update pareto_research_private.official_cache set market_attempts=array[now()-interval '1 hour',now()-interval '2 hours',now()-interval '3 hours',now()-interval '4 hours'];");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_lanes(true);")).reason,"NOT_DUE_OR_BUDGET");
sql("set role authenticated;select public.pareto_cache_acquire_lanes(true);",admin,false);

sql("create table public.story_thesis_versions(id uuid,story_id uuid,version_number integer,title text,thesis text,status text,market_question text,confirmation_trigger text,invalidation_trigger text,next_catalyst text,change_reason text,effective_at timestamptz,created_at timestamptz);create table public.market_regime_current(regime_id uuid,version_id uuid,projection_mode text,state text,state_kind text,confidence_label text,as_of timestamptz);grant select on public.story_thesis_versions,public.market_regime_current to service_role;insert into public.story_thesis_versions values(gen_random_uuid(),'11111111-1111-4111-8111-111111111111',1,'Fixture','Historical fixture thesis','monitor','Question','Confirm','Invalidate','Catalyst','Reason',now()-interval '2 days',now()-interval '2 days'),(gen_random_uuid(),'11111111-1111-4111-8111-111111111111',2,'Fixture','Newer fixture thesis','monitor','Question','Confirm','Invalidate','Catalyst','Reason',now()-interval '1 day',now()-interval '1 day');");
sql(readFileSync(new URL("../storage/shared-thesis-memory.sql",import.meta.url),"utf8"));
const memoryResult=JSON.parse(sql("set role service_role;select public.pareto_cache_thesis_refresh();"));assert.equal(memoryResult.versions,2);assert.equal(memoryResult.stories,1);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_thesis_memory;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select jsonb_array_length(versions) from public.pareto_thesis_memory;"),"2");
sql("set role anon;select * from public.pareto_thesis_memory;",admin,false);
sql("set role authenticated;select public.pareto_cache_research_context();",admin,false);
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_research_context();")).versions.length,2);

sql(readFileSync(new URL("../storage/market-seed.sql",import.meta.url),"utf8"));
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_seed();")).status,"NO_PENDING_SEED");
sql("insert into pareto_research_private.market_seed(singleton,seed) values(true,'{\"id\":\"connector-fixture\",\"records\":[]}');");
const seedLease=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_seed();"));assert.equal(seedLease.seed.id,"connector-fixture");
const seeded={...payload2,connectorSeedId:"connector-fixture"};
sql("set role service_role;select public.pareto_cache_commit_dashboard('"+seedLease.lease+"',"+seedLease.revision+",'"+JSON.stringify(seeded)+"','"+JSON.stringify(snapshot3)+"');");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_seed();")).status,"NO_PENDING_SEED");
sql("set role authenticated;select public.pareto_cache_acquire_seed();",admin,false);

sql(readFileSync(new URL("../storage/research-editions.sql",import.meta.url),"utf8"));
const stamp=new Date(Date.now()-60000).toISOString(),edition={version:2,editionId:"fixture-hosted",asOf:stamp,assessments:[],unavailable:["XAUUSD","SPX","NDX","SEMIS","USDJPY","EURUSD"].flatMap(market=>["1–5 sessions","2–6 weeks","3–6 months"].map(horizon=>({market,horizon,reason:"Fixture"})))};
const rpc=(e:any)=>"select public.pareto_publish_research_edition('"+JSON.stringify(e)+"'::jsonb,'"+ "a".repeat(64)+"');";
assert.equal(JSON.parse(sql("set role service_role;"+rpc(edition))).status,"PUBLISHED");
assert.equal(JSON.parse(sql("set role service_role;"+rpc(edition))).status,"ALREADY_PUBLISHED");
sql("set role service_role;"+rpc({...edition,unavailable:[]}),admin,false);
sql("set role service_role;"+rpc({...edition,editionId:"duplicates",unavailable:Array(18).fill(edition.unavailable[0])}),admin,false);
sql("set role service_role;"+rpc({...edition,editionId:"older",asOf:new Date(Date.now()-120000).toISOString()}),admin,false);
sql("set role authenticated;"+rpc(edition),admin,false);
sql("set role anon;select * from public.pareto_research_editions;",admin,false);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_research_editions;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select count(*) from public.pareto_research_editions;"),"1");
sql("set role service_role;update public.pareto_research_editions set edition_id='changed';",admin,false);

sql("create table public.power_stack_intelligence_editions(owner_user_id uuid not null,edition_as_of timestamptz not null,payload jsonb not null,created_at timestamptz not null default now());alter table public.power_stack_intelligence_editions enable row level security;grant select on public.power_stack_intelligence_editions to authenticated;create policy fixture_ps_owner on public.power_stack_intelligence_editions for select to authenticated using(owner_user_id=(select auth.uid()));");
sql("insert into public.power_stack_intelligence_editions(owner_user_id,edition_as_of,payload) values ('11111111-1111-4111-8111-111111111111','2026-12-03T00:00:00Z','{\"contract\":\"ps-investment-intelligence/1\",\"decisionWatch\":[{\"ticker\":\"TSLA\",\"group\":\"CONSIDER\",\"asOf\":\"2026-12-02\",\"summary\":\"Fixture\",\"amount\":123}],\"history\":[]}'),('22222222-2222-4222-8222-222222222222','2026-12-04T00:00:00Z','{\"contract\":\"ps-investment-intelligence/1\",\"decisionWatch\":[],\"history\":[]}');");
sql(readFileSync(new URL("../storage/power-stack-review-archive.sql",import.meta.url),"utf8"));
sql("set role anon;select * from public.pareto_power_stack_review_archive;",admin,false);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_power_stack_review_archive;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select jsonb_array_length(decision_watch) from public.pareto_power_stack_review_archive;"),"1");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select (decision_watch->0)?'amount' from public.pareto_power_stack_review_archive;"),"f");


sql("create table public.issuer_earnings_results(id text,ticker text,company_name text,fiscal_period text,filing_day date,released_at timestamptz,verification_status text);create table public.issuer_earnings_metrics(result_id text,metric_key text,accounting_basis text,period_basis text,value_numeric numeric,unit text,source_url text,captured_at timestamptz,verification_status text);grant select on public.issuer_earnings_results,public.issuer_earnings_metrics to service_role;insert into public.issuer_earnings_results values('r','NVDA','Fixture','Q3 FY2027','2026-11-17',null,'partial');insert into public.issuer_earnings_metrics values('r','revenue','SEC_US_GAAP','fiscal_quarter',100,'USD','https://www.sec.gov/fixture',now()-interval '1 day','verified'),('r','net_income','SEC_US_GAAP','fiscal_quarter',50,'USD','https://www.sec.gov/fixture',now()-interval '1 day','unverified');");
sql(readFileSync(new URL("../storage/earnings-archive-context.sql",import.meta.url),"utf8"));
sql("set role authenticated;select public.pareto_cache_research_context();",admin,false);
sql("set role anon;select public.pareto_cache_research_context();",admin,false);
const ctxEarnings=JSON.parse(sql("set role service_role;select public.pareto_cache_research_context();"));
assert.equal(ctxEarnings.versions.length,2);assert.equal(ctxEarnings.earnings.length,1);assert.equal(ctxEarnings.earnings[0].released_at,null);assert.equal(ctxEarnings.earnings[0].metric_key,"revenue");

// On-demand reservation shares the existing atomic 24-hour budget; no browser grants.
sql(readFileSync(new URL("../storage/quote-on-demand.sql",import.meta.url),"utf8"));
sql("set role authenticated;select public.pareto_quote_reserve('TWELVE','SPY');",admin,false);
sql("set role anon;select public.pareto_quote_reserve('ISAHAM','5183');",admin,false);
sql("update pareto_research_private.official_cache set market_attempts=array[]::timestamptz[];");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_quote_reserve('TWELVE','SPY');")).status,"RESERVED");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_quote_reserve('TWELVE','SPY');")).status,"COOLDOWN");
sql("update pareto_research_private.official_cache set market_attempts=array[now(),now()-interval '1 hour',now()-interval '2 hours',now()-interval '3 hours'];");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_quote_reserve('TWELVE','QQQ');")).status,"QUOTA_LIMIT");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_quote_reserve('ISAHAM','5183');")).status,"RESERVED");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_quote_reserve('ISAHAM','BAD');")).status,"INVALID");

// Preserve last known source evidence; derived X bridge must remain owner-only.
sql("create table public.x_wire_posts(post_id text,handle text,original_url text,published_at timestamptz,retrieved_at timestamptz,body text,original_verified boolean,intake_status text);grant select on public.x_wire_posts to service_role;insert into public.x_wire_posts values('12345678','KobeissiLetter','https://x.com/KobeissiLetter/status/12345678',now()-interval '10 days',now()-interval '9 days','Fixture discovery',false,'discovery');");
sql("alter table public.research_intake_items add column claim_checks jsonb, add column expert_notes jsonb, add column transcript_motion_leads jsonb;");
sql(readFileSync(new URL("../storage/creator-source-depth.sql",import.meta.url),"utf8"));
sql(readFileSync(new URL("../storage/replacement-aware-feeds.sql",import.meta.url),"utf8"));
sql("update public.pareto_creator_feed set refreshed_at=null where singleton;");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_creator_refresh();")).status,"REFRESHED");
assert.equal(sql("select count(*) from public.pareto_creator_feed f cross join lateral jsonb_array_elements(f.records) r where r->>'transcriptStatus'='PARTIAL' and jsonb_typeof(r->'creatorDetails')='object';"),"1");
sql("set role service_role;select public.pareto_cache_x_archive_refresh();");
assert.equal(sql("set role service_role;select jsonb_array_length(posts) from public.pareto_x_archive;"),"1");
sql("set role anon;select * from public.pareto_x_archive;",admin,false);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(*) from public.pareto_x_archive;"),"0");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select count(*) from public.pareto_x_archive;"),"1");


/* Atomic report delivery: use the actual report and projection migrations.
 * Model the existing production service-role table grants in this local fixture;
 * the delivery migration itself grants only execution of the new function. */
sql(readFileSync(new URL("../storage/research-report-index.sql",import.meta.url),"utf8"));
sql(readFileSync(new URL("../storage/research-review-candidates.sql",import.meta.url),"utf8"));
sql(readFileSync(new URL("../storage/unified-research-display.sql",import.meta.url),"utf8"));
sql("grant select,insert,update on public.pareto_research_report_index to service_role;");
sql(readFileSync(new URL("../storage/atomic-research-report-delivery.sql",import.meta.url),"utf8"));
const report={marker:"MP-fixture-atomic",lane:"MACRO",report_day:"2026-12-04",status:"PARTIAL",title:"Fixture delivery",report_url:"https://docs.google.com/document/d/fixture_123456/edit",summary:"Verified fixture summary",limitations:"Fixture limitations"};
const reportBody="Dated research fixture, not a real market claim.";
const lit=(s:string)=>"'"+s.replaceAll("'","''")+"'";
const deliver=(r:any,b=reportBody)=>"select public.pareto_deliver_research_report("+lit(JSON.stringify(r))+"::jsonb,"+lit(b)+");";
const call=(r:any,b=reportBody)=>JSON.parse(sql("set role service_role;"+deliver(r,b)));
assert.equal(call(report).status,"DELIVERED");
assert.equal(call(report).status,"ALREADY_DELIVERED");
assert.equal(sql("select count(*) from public.pareto_research_report_index where marker='MP-fixture-atomic';"),"1");
assert.equal(sql("select body from public.pareto_research_display where key='report:MP-fixture-atomic';"),reportBody);
assert.equal(sql("set role anon;select payload ? 'report_url' from public.pareto_research_display where key='report:MP-fixture-atomic';"),"f");
sql("set role anon;"+deliver(report),admin,false);
sql("set role authenticated;"+deliver(report),admin,false);
sql("set role service_role;"+deliver({...report,title:"Conflicting title"}),admin,false);
sql("set role service_role;"+deliver(report,"Conflicting body"),admin,false);
sql("set role service_role;"+deliver({...report,marker:"MP-fixture-private"},"Private account data: example@example.com"),admin,false);
assert.equal(sql("select count(*) from public.pareto_research_report_index where marker='MP-fixture-private';"),"0");
sql("set role service_role;"+deliver({...report,marker:"MP-fixture-projection",summary:"Private locator https://docs.google.com/document/d/fixture_123456/edit"}),admin,false);
assert.equal(sql("select count(*) from public.pareto_research_report_index where marker='MP-fixture-projection';"),"0");
const legacy={...report,marker:"MP-fixture-legacy"};
sql("insert into public.pareto_research_report_index(owner_id,marker,lane,report_day,status,title,report_url,summary,limitations) select owner_id,"+[legacy.marker,legacy.lane,legacy.report_day,legacy.status,legacy.title,legacy.report_url,legacy.summary,legacy.limitations].map(lit).join(",")+" from public.pareto_dashboard_snapshot where singleton;");
assert.equal(call(legacy).status,"RECOVERED");
assert.equal(call(legacy).status,"ALREADY_DELIVERED");
const missing={...report,marker:"MP-fixture-missing-display"};
sql("insert into public.pareto_research_report_index(owner_id,marker,lane,report_day,status,title,report_url,summary,limitations) select owner_id,"+[missing.marker,missing.lane,missing.report_day,missing.status,missing.title,missing.report_url,missing.summary,missing.limitations].map(lit).join(",")+" from public.pareto_dashboard_snapshot where singleton;delete from public.pareto_research_display where key='report:MP-fixture-missing-display';");
assert.equal(call(missing).status,"RECOVERED");
sql("insert into public.pareto_research_display(key,payload,body) values('report:MP-fixture-orphan','{}','Unrelated existing report');");
sql("set role service_role;"+deliver({...report,marker:"MP-fixture-orphan"}),admin,false);
assert.equal(sql("select count(*) from public.pareto_research_report_index where marker='MP-fixture-orphan';"),"0");
assert.equal(sql("select body from public.pareto_research_display where key='report:MP-fixture-orphan';"),"Unrelated existing report");
sql("update public.pareto_research_report_index set review_candidates='[{\"kind\":\"MARKET\"}]' where marker='MP-fixture-atomic';");
assert.equal(call(report).status,"ALREADY_DELIVERED");
assert.equal(sql("select jsonb_array_length(review_candidates) from public.pareto_research_report_index where marker='MP-fixture-atomic';"),"1");
console.log("Atomic research report delivery: exact replay, legacy recovery, privacy, conflict rollback and permissions passed");

sql(readFileSync(new URL("../storage/research-report-log-time.sql",import.meta.url),"utf8"));
const matchClock=(marker:string)=>sql("select d.report_logged_at=i.created_at from public.pareto_research_display d join public.pareto_research_report_index i on d.key='report:'||i.marker where i.marker="+lit(marker)+";");
assert.equal(matchClock(report.marker),"t");
assert.equal(matchClock(legacy.marker),"t");
assert.equal(sql("select report_logged_at is null from public.pareto_research_display where key='report:MP-fixture-orphan';"),"t");
const nextReport={...report,marker:"MP-fixture-log-new"};
assert.equal(call(nextReport).status,"DELIVERED");assert.equal(matchClock(nextReport.marker),"t");
const firstClock=sql("select report_logged_at::text from public.pareto_research_display where key='report:MP-fixture-log-new';");
sql("update public.pareto_research_report_index set review_candidates='[]' where marker='MP-fixture-log-new';");
assert.equal(sql("select report_logged_at::text from public.pareto_research_display where key='report:MP-fixture-log-new';"),firstClock);
assert.equal(call(nextReport).status,"ALREADY_DELIVERED");
assert.equal(sql("set role anon;select report_logged_at is not null and not(payload?'report_url') from public.pareto_research_display where key='report:MP-fixture-log-new';"),"t");
sql("set role anon;update public.pareto_research_display set report_logged_at=now() where key='report:MP-fixture-log-new';",admin,false);
console.log("Report log chronology: exact owner index clock, immutable replay, no private pointer and missing clock preserved");

sql(readFileSync(new URL("../storage/x-wire-lane.sql",import.meta.url),"utf8"));
sql("set role anon;select public.pareto_cache_acquire_x();",admin,false);
sql("set role authenticated;select public.pareto_cache_acquire_x();",admin,false);
sql("update pareto_research_private.official_cache set lease=null,lease_until=null,x_attempt_at=null;");
const beforeX=sql("select jsonb_build_object('macro',last_attempt_at,'market',market_attempts,'payload',payload-'xHosted')::text from pareto_research_private.official_cache;");
const beforeXDashboard=sql("select (snapshot-'xWire')::text from public.pareto_dashboard_snapshot;");
const xl=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_x();"));
assert.ok(xl.lease);assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_x();")).reason,"LEASE");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_lanes(true);")).reason,"LEASE");
const xHosted={posts:[],attempts:[],blockedUntil:null},xView={status:"UNAVAILABLE",verifiedCount:0,posts:[],attempts:[],asOf:null,latestPublishedAt:null};
const xcommit=(rev:number,view=xView)=>"select public.pareto_cache_commit_x("+lit(xl.lease)+","+rev+","+lit(JSON.stringify(xHosted))+"::jsonb,"+lit(JSON.stringify(view))+"::jsonb);";
sql("set role authenticated;"+xcommit(xl.revision),admin,false);
sql("set role service_role;"+xcommit(xl.revision+1),admin,false);
sql("set role service_role;"+xcommit(xl.revision,{...xView,verifiedCount:1}),admin,false);
assert.equal(JSON.parse(sql("set role service_role;"+xcommit(xl.revision))).status,"COMMITTED");
assert.equal(beforeX,sql("select jsonb_build_object('macro',last_attempt_at,'market',market_attempts,'payload',payload-'xHosted')::text from pareto_research_private.official_cache;"));
assert.equal(beforeXDashboard,sql("select (snapshot-'xWire')::text from public.pareto_dashboard_snapshot;"));
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_x();")).reason,"COOLDOWN");
console.log("X Wire independent lane: shared fence, cooldown, unchanged macro/market data, owner boundary passed");

// Large-cache admission regression; isolated test database only, no production filler.
sql(readFileSync(new URL("../storage/official-cache-capacity-7mb.sql",import.meta.url),"utf8"));
sql("update pareto_research_private.official_cache set lease=null,lease_until=null,payload=jsonb_build_object('version',1,'entries',jsonb_build_object('fixture',repeat('x',6500000)));update pareto_research_private.market_seed set seed=jsonb_build_object('id','connector-capacity-fixture','padding',repeat('x',100000));");
const capacityLease=JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_seed()-'payload'-'seed';"));
assert.ok(capacityLease.lease);assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_commit_dashboard("+lit(capacityLease.lease)+"::uuid,"+capacityLease.revision+",jsonb_build_object('version',1,'entries',jsonb_build_object('fixture',repeat('x',6999800))),(select snapshot from public.pareto_dashboard_snapshot where singleton));")).status,"COMMITTED");
assert.equal(sql("select (octet_length(payload::text)>6900000)::text from pareto_research_private.official_cache;"),"true");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_acquire_seed()-'payload'-'seed';")).status,"DEFERRED");
assert.equal(sql("select has_function_privilege('anon','public.pareto_cache_acquire_seed()','EXECUTE')::text;"),"false");
console.log("7MB cache capacity: large commit, import ceiling and access boundary passed");

 // Adanos personal handoff: synthetic data only; no provider or production writes.
sql(readFileSync(new URL("../storage/adanos-personal-handoff.sql",import.meta.url),"utf8"));
const adNow=new Date(Date.now()-60000), adDay=new Date(adNow.getTime()-86400000).toISOString().slice(0,10);
const adRow={symbol:"TEST",source:"x",from:adDay,to:adDay,retrievedAt:adNow.toISOString(),mentions:100,buzz:50,sentiment:0.1,bullishPct:30,bearishPct:20,trend:"rising"};
const adPacket={version:1,licensedForPrivateDisplay:true,rows:[adRow]};
const adCall=(p:unknown)=>"select public.pareto_store_adanos_personal("+lit(JSON.stringify(p))+"::jsonb);";
sql("set role anon;"+adCall(adPacket),admin,false);
sql("set role authenticated;"+adCall(adPacket),admin,false);
sql("set role service_role;"+adCall({...adPacket,licensedForPrivateDisplay:false}),admin,false);
sql("set role service_role;"+adCall({...adPacket,rows:[adRow,adRow]}),admin,false);
sql("set role service_role;"+adCall({...adPacket,rows:[{...adRow,raw:"fixture only"}]}),admin,false);
const adBefore=sql("select revision||':'||md5(snapshot::text) from public.pareto_dashboard_snapshot;");
assert.equal(JSON.parse(sql("set role service_role;"+adCall(adPacket))).status,"STORED");
assert.equal(JSON.parse(sql("set role service_role;"+adCall(adPacket))).status,"UNCHANGED");
sql("set role service_role;"+adCall({...adPacket,rows:[{...adRow,buzz:51}]}),admin,false);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select count(payload) from public.pareto_adanos_personal;"),"1");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(payload) from public.pareto_adanos_personal;"),"0");
sql("set role anon;select payload from public.pareto_adanos_personal;",admin,false);
sql("set role authenticated;update public.pareto_adanos_personal set payload='{}';",admin,false);
assert.equal(sql("select revision||':'||md5(snapshot::text) from public.pareto_dashboard_snapshot;"),adBefore);
assert.equal(sql("select count(*) from public.pareto_research_display where payload ? 'adanosSentiment';"),"0");
console.log("Adanos handoff: owner-only visibility, validation, idempotency and independent snapshot passed");


// Bursa personal lane: synthetic fixture only; no provider or production calls.
sql(readFileSync(new URL("../storage/bursa-personal.sql",import.meta.url),"utf8"));
const {bursaPersonalHistory,bursaWindow}=await import("../collectors/eodhd-bursa-personal.ts");
const bpNow=new Date(Date.now()-60000),bpWindow=bursaWindow(bpNow);
const bpBars=Array.from({length:365},(_,i)=>new Date(Date.parse(bpWindow.from)+i*86400000)).filter(d=>d.getUTCDay()>0&&d.getUTCDay()<6).map((d,i)=>({date:d.toISOString().slice(0,10),open:10+i*.01,high:11+i*.01,low:9+i*.01,close:10+i*.01,adjusted_close:8+i*.008,volume:1000}));
const bpRows=["5347.KLSE","6742.KLSE","5141.KLSE"].map(symbol=>bursaPersonalHistory(symbol,bpBars,bpNow)!);
const bpBefore=sql("select revision||':'||md5(snapshot::text) from public.pareto_dashboard_snapshot;");
sql("set role anon;select public.pareto_cache_bursa_reserve();",admin,false);
sql("set role authenticated;select public.pareto_cache_bursa_reserve();",admin,false);
const bpLease=JSON.parse(sql("set role service_role;select public.pareto_cache_bursa_reserve();"));
assert.equal(bpLease.status,"RESERVED");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_bursa_reserve();")).status,"ALREADY_ATTEMPTED");
const bpCommit=(rows:unknown,lease=bpLease.lease)=>"select public.pareto_cache_bursa_commit("+lit(lease)+"::uuid,"+lit(JSON.stringify(rows))+"::jsonb);";
sql("set role authenticated;"+bpCommit(bpRows),admin,false);
sql("set role service_role;"+bpCommit([{...bpRows[0],currency:"USD"}]),admin,false);
sql("set role service_role;"+bpCommit([bpRows[0],bpRows[0]]),admin,false);
assert.equal(JSON.parse(sql("set role service_role;"+bpCommit(bpRows))).status,"STORED");
assert.equal(JSON.parse(sql("set role service_role;select public.pareto_cache_bursa_check();")).stored,3);
sql("set role service_role;"+bpCommit(bpRows),admin,false);
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';select count(payload) from public.pareto_bursa_personal;"),"3");
assert.equal(sql("set role authenticated;set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';select count(payload) from public.pareto_bursa_personal;"),"0");
sql("set role anon;select payload from public.pareto_bursa_personal;",admin,false);
sql("set role authenticated;update public.pareto_bursa_personal set payload='{}';",admin,false);
assert.equal(sql("select revision||':'||md5(snapshot::text) from public.pareto_dashboard_snapshot;"),bpBefore);
console.log("Bursa personal store: daily reservation, private visibility, invalid packet rollback and independent snapshot passed");
