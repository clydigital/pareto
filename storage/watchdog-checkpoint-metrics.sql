CREATE OR REPLACE FUNCTION pareto_research_private.refresh_desk_health()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
  'checkpoint_health',coalesce((select jsonb_object_agg(x.s,x.n) from (select checkpoint_status s,count(*) n from pareto_research_private.delivery_checkpoint_health where report_day>=day-1 group by checkpoint_status)x),'{}'::jsonb),
  'late_checkpoints',coalesce((select jsonb_agg(to_jsonb(x)) from (select marker,lane,scheduled_for,checkpoint_target,archive_error_code from pareto_research_private.delivery_checkpoint_health where checkpoint_status='CHECKPOINT_LATE' and report_day>=day-1 order by checkpoint_target limit 25)x),'[]'::jsonb),
  'archive_quota_health',(select to_jsonb(q) from pareto_research_private.archive_quota_health q),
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
end $function$
;
