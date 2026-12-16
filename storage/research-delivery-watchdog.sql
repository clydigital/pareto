-- Private mirror of verified AI schedule; this does not trigger AI runs.
create table pareto_research_private.delivery_schedule_contract (
 prefix text not null check(prefix in ('ME','AI16','CMI','MP','BRI')),
 lane text not null check(lane in ('EVENTS','AI16','CREATOR','MACRO','INVESTIGATION')),
 local_time time not null,
 iso_days smallint[] not null check(cardinality(iso_days)>0 and iso_days <@ array[1,2,3,4,5,6,7]::smallint[]),
 effective_from date not null,
 enabled boolean not null default true,
 verified_at timestamptz not null default now(),
 primary key(prefix,local_time)
);
alter table pareto_research_private.delivery_schedule_contract enable row level security;
revoke all on pareto_research_private.delivery_schedule_contract from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert,update on pareto_research_private.delivery_schedule_contract to service_role;
-- RRULE expansion verified against all five active automation schedules on 17 Dec MYT.
insert into pareto_research_private.delivery_schedule_contract(prefix,lane,local_time,iso_days,effective_from) values
 ('ME','EVENTS','07:35',array[1,2,3,4,5,6]::smallint[],'2026-12-17'),
 ('ME','EVENTS','19:35',array[1,2,3,4,5,7]::smallint[],'2026-12-17'),
 ('AI16','AI16','08:00',array[1,2,3,4,5,6,7]::smallint[],'2026-12-17'),
 ('CMI','CREATOR','08:25',array[1,2,3,4,5,6,7]::smallint[],'2026-12-17'),
 ('MP','MACRO','09:40',array[1,2,3,4,5,6]::smallint[],'2026-12-17'),
 ('MP','MACRO','20:55',array[1,2,3,4,5]::smallint[],'2026-12-17'),
 ('BRI','INVESTIGATION','09:45',array[2,3,4,5,6]::smallint[],'2026-12-17'),
 ('BRI','INVESTIGATION','21:25',array[1,2,3,4,5,7]::smallint[],'2026-12-17');

create function pareto_research_private.expected_delivery_plan(p_from date,p_through date)
returns table(marker text,lane text,report_day date,scheduled_for timestamptz,due_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select s.prefix||'-'||to_char(d.day,'YYYYMMDD')||'-'||to_char(d.day+s.local_time,'HH24MI'),s.lane,d.day,
 (d.day+s.local_time) at time zone 'Asia/Kuala_Lumpur',
 ((d.day+s.local_time) at time zone 'Asia/Kuala_Lumpur')+interval '90 minutes'
 from pareto_research_private.delivery_schedule_contract s
 cross join lateral (select p_from+g as day from generate_series(0,least(8,p_through-p_from)) g where p_from is not null and p_through is not null and p_through>=p_from and p_through-p_from<=8) d
 where s.enabled and d.day>=s.effective_from and extract(isodow from d.day)::smallint=any(s.iso_days)
 order by 4,1
$$;

create view pareto_research_private.delivery_health with (security_invoker=true) as
select j.marker,j.lane,j.report_day,j.state,j.due_at,j.draft_frozen_at,j.archive_error_code,j.error_code,j.attempts,j.next_attempt_at,j.delivered_at,
 case when j.state='DELIVERED' then case when exists (
  select 1 from public.pareto_research_report_index i join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=i.owner_id
  join public.pareto_research_display d on d.key='report:'||i.marker
  where i.marker=j.marker and d.body=j.frozen_body
  and jsonb_build_object('marker',i.marker,'lane',i.lane,'report_day',i.report_day::text,'status',i.status,'title',i.title,'report_url',i.report_url,'summary',i.summary,'limitations',i.limitations)=j.frozen_report
  and d.payload=jsonb_build_object('marker',i.marker,'lane',i.lane,'report_day',i.report_day,'status',i.status,'title',i.title,'summary',i.summary,'limitations',i.limitations,'review_candidates',coalesce(i.review_candidates,'[]'::jsonb))
 ) then 'DELIVERY_VERIFIED' else 'DELIVERY_DRIFT' end
 when j.state='BLOCKED' then 'BLOCKED'
 when j.state in ('READY','RETRY') then case when j.due_at<now() then 'OVERDUE_DELIVERY' else 'DELIVERY_PENDING' end
 when exists(select 1 from public.pareto_research_report_index i join public.pareto_research_display d on d.key='report:'||i.marker where i.marker=j.marker and nullif(btrim(d.body),'') is not null) then 'INDEXED_WITHOUT_OUTBOX_RECEIPT'
 when j.draft_frozen_at is not null then case when j.due_at<now() then 'OVERDUE_ARCHIVE' else 'ARCHIVE_PENDING' end
 when j.due_at<now() then 'OVERDUE_NO_CHECKPOINT'
 else 'EXPECTED' end as health
from pareto_research_private.delivery_jobs j;
revoke all on pareto_research_private.delivery_health from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.delivery_health to service_role;

create table pareto_research_private.desk_health_snapshot(
 singleton boolean primary key default true check(singleton),
 checked_at timestamptz not null,
 metrics jsonb not null
);
alter table pareto_research_private.desk_health_snapshot enable row level security;
revoke all on pareto_research_private.desk_health_snapshot from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert,update on pareto_research_private.desk_health_snapshot to service_role;

create function pareto_research_private.refresh_desk_health()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare day date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; n int; m jsonb;
begin
 -- Bounded catch-up protects missed slots even if the monitor itself briefly stopped.
 insert into pareto_research_private.delivery_jobs(marker,lane,report_day,due_at)
 select p.marker,p.lane,p.report_day,p.due_at from pareto_research_private.expected_delivery_plan(day-6,day+1) p
 on conflict(marker) do nothing;
 get diagnostics n=row_count;
 select jsonb_build_object(
  'local_day',day,'registered_this_check',n,
  'schedule_verified_at',(select min(verified_at) from pareto_research_private.delivery_schedule_contract where enabled),
  'schedule_review_due',coalesce((select min(verified_at)<now()-interval '7 days' from pareto_research_private.delivery_schedule_contract where enabled),true),
  'delivery_health',coalesce((select jsonb_object_agg(h,c) from (select health h,count(*) c from pareto_research_private.delivery_health group by health) x),'{}'::jsonb),
  'open_due',coalesce((select jsonb_agg(to_jsonb(x)) from (select marker,lane,health,due_at,attempts,error_code,archive_error_code from pareto_research_private.delivery_health where health in ('OVERDUE_NO_CHECKPOINT','OVERDUE_ARCHIVE','OVERDUE_DELIVERY','DELIVERY_DRIFT','INDEXED_WITHOUT_OUTBOX_RECEIPT') order by due_at nulls last,marker limit 25) x),'[]'::jsonb),
  'index_without_body',(select count(*) from public.pareto_research_report_index i left join public.pareto_research_display d on d.key='report:'||i.marker where nullif(btrim(d.body),'') is null),
  'display_without_index',(select count(*) from public.pareto_research_display d where key like 'report:%' and not exists(select 1 from public.pareto_research_report_index i where d.key='report:'||i.marker)),
  'market_cache',(select jsonb_build_object('revision',c.revision,'committed_at',c.committed_at,'technical_session',c.payload#>>'{technicalRefresh,session}','technical_as_of',c.payload#>>'{technicalRefresh,asOf}','status',c.payload#>>'{technicalRefresh,status}','core_ready',c.payload#>'{technicalRefresh,coreReady}','core_total',c.payload#>'{technicalRefresh,coreTotal}','prices',c.payload#>'{technicalRefresh,prices}','total',c.payload#>'{technicalRefresh,total}','native',c.payload#>'{technicalRefresh,native}','projected',c.payload#>'{technicalRefresh,projected}','required_gaps',c.payload#>'{technicalRefresh,requiredGaps}') from pareto_research_private.official_cache c where singleton),
  'dashboard',(select jsonb_build_object('revision',s.revision,'committed_at',s.committed_at,'expected_session',s.snapshot->>'expectedSession','universe_session',s.snapshot#>>'{universeDaily,session}','coverage',s.snapshot#>'{universeDaily,coverage}') from public.pareto_dashboard_snapshot s where singleton),
  'powerstack',(select jsonb_build_object('edition_as_of',e.edition_as_of,'legacy_technical_source_at',e.payload#>>'{technicalCoverage,retrievedSourceGeneratedAt}','native_supplement_session',e.payload#>>'{technicalCoverage,nativeCacheSupplement,session}','native_supplement_count',e.payload#>'{technicalCoverage,nativeCacheSupplement,matchedReady}') from public.power_stack_intelligence_editions e join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=e.owner_user_id order by e.edition_as_of desc limit 1),
  'powerstack_quote_latest',(select max(observed_on) from public.power_stack_quote_observations),
  'delivery_worker_last_success',(select max(r.end_time) from cron.job_run_details r join cron.job j on j.jobid=r.jobid where j.jobname='pareto-delivery-outbox' and r.status='succeeded'),
  'limits','Cached observations only; expected_session from persisted dashboard, not independent exchange calendar; no provider requests, no AI dispatch, no portfolio writes.'
 ) into m;
 insert into pareto_research_private.desk_health_snapshot(singleton,checked_at,metrics) values(true,now(),m)
 on conflict(singleton) do update set checked_at=excluded.checked_at,metrics=excluded.metrics;
 return m;
end $$;
revoke all on function pareto_research_private.expected_delivery_plan(date,date),pareto_research_private.refresh_desk_health() from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.expected_delivery_plan(date,date),pareto_research_private.refresh_desk_health() to service_role;


-- Derive health flags from actual persisted source clocks; no market-data acquisition.
create view pareto_research_private.desk_freshness_health with (security_invoker=true) as
select s.checked_at,v.check_key,v.status,v.observed,v.expected
from pareto_research_private.desk_health_snapshot s
cross join lateral (values
 ('watchdog_heartbeat',case when s.checked_at<now()-interval '35 minutes' then 'STALE' else 'CURRENT' end,s.checked_at::text,'within 35 minutes'),
 ('delivery_worker_heartbeat',case when s.metrics->>'delivery_worker_last_success' is null then 'UNKNOWN' when (s.metrics->>'delivery_worker_last_success')::timestamptz<now()-interval '20 minutes' then 'STALE' else 'CURRENT' end,s.metrics->>'delivery_worker_last_success','within 20 minutes'),
 ('schedule_contract_review',case when coalesce((s.metrics->>'schedule_verified_at')::timestamptz<now()-interval '7 days',true) then 'REVIEW_REQUIRED' else 'CURRENT' end,s.metrics->>'schedule_verified_at','verified against enabled scheduler within 7 days'),
 ('market_revision_alignment',case when s.metrics#>>'{market_cache,revision}' is null or s.metrics#>>'{dashboard,revision}' is null then 'UNKNOWN' when s.metrics#>>'{market_cache,revision}' is distinct from s.metrics#>>'{dashboard,revision}' then 'MISMATCH' else 'MATCHED' end,s.metrics#>>'{dashboard,revision}',s.metrics#>>'{market_cache,revision}'),
 ('market_technical_session',case when s.metrics#>>'{market_cache,technical_session}' is null or s.metrics#>>'{dashboard,expected_session}' is null then 'UNKNOWN' when s.metrics#>>'{market_cache,technical_session}' is distinct from s.metrics#>>'{dashboard,expected_session}' then 'MISMATCH' else 'MATCHED_CACHED_EXPECTATION' end,s.metrics#>>'{market_cache,technical_session}',s.metrics#>>'{dashboard,expected_session}'),
 ('core_technical_coverage',case when s.metrics#>>'{market_cache,core_ready}' is null or s.metrics#>>'{market_cache,core_total}' is null then 'UNKNOWN' when (s.metrics#>>'{market_cache,core_ready}')::int<(s.metrics#>>'{market_cache,core_total}')::int then 'PARTIAL' else 'COMPLETE' end,s.metrics#>>'{market_cache,core_ready}',s.metrics#>>'{market_cache,core_total}'),
 ('native_history_coverage',case when s.metrics#>>'{market_cache,native}' is null or s.metrics#>>'{market_cache,total}' is null then 'UNKNOWN' when (s.metrics#>>'{market_cache,native}')::int<(s.metrics#>>'{market_cache,total}')::int then 'PARTIAL' else 'COMPLETE' end,s.metrics#>>'{market_cache,native}',s.metrics#>>'{market_cache,total}'),
 ('powerstack_legacy_technical_source',case when s.metrics#>>'{powerstack,legacy_technical_source_at}' is null or s.metrics#>>'{dashboard,expected_session}' is null then 'UNKNOWN' when (s.metrics#>>'{powerstack,legacy_technical_source_at}')::timestamptz::date < (s.metrics#>>'{dashboard,expected_session}')::date then 'LAGGING' else 'NOT_OLDER_THAN_CACHED_EXPECTATION' end,s.metrics#>>'{powerstack,legacy_technical_source_at}',s.metrics#>>'{dashboard,expected_session}'),
 ('powerstack_quote_ledger_latest',case when s.metrics->>'powerstack_quote_latest' is null or s.metrics#>>'{dashboard,expected_session}' is null then 'UNKNOWN' when (s.metrics->>'powerstack_quote_latest')::date < (s.metrics#>>'{dashboard,expected_session}')::date then 'LAGGING' else 'LATEST_NOT_OLDER_COVERAGE_UNVERIFIED' end,s.metrics->>'powerstack_quote_latest',s.metrics#>>'{dashboard,expected_session}'),
 ('report_index_integrity',case when coalesce((s.metrics->>'index_without_body')::int,0)>0 or coalesce((s.metrics->>'display_without_index')::int,0)>0 then 'INCONSISTENT' else 'MATCHED' end,'missing bodies='||coalesce(s.metrics->>'index_without_body','unknown')||'; orphan display='||coalesce(s.metrics->>'display_without_index','unknown'),'zero missing bodies and orphan display reports')
) v(check_key,status,observed,expected) where s.singleton;
revoke all on pareto_research_private.desk_freshness_health from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.desk_freshness_health to service_role;

-- Scheduler uses existing administrative SQL role; do not widen cron schema access.
revoke execute on function pareto_research_private.refresh_desk_health() from service_role;

-- Operator schedules separately on production only after validation:
-- select cron.schedule('pareto-delivery-watchdog','*/15 * * * *','select pareto_research_private.refresh_desk_health();');
