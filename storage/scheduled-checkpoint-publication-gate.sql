-- Cutover for new scheduled reports; historical and manual markers are unchanged.
alter table pareto_research_private.delivery_jobs add constraint scheduled_delivery_requires_checkpoint check (
 not (marker ~ '^(ME|AI16|CMI|MP|BRI)-[0-9]{8}-[0-9]{4}$' and split_part(marker,'-',2)>='20261217')
 or frozen_report is null or draft_frozen_at is not null
);
create function pareto_research_private.require_scheduled_report_handoff()
returns trigger language plpgsql security invoker set search_path='' as $$
declare m text; j pareto_research_private.delivery_jobs%rowtype; metadata jsonb;
begin
 if tg_table_name='pareto_research_report_index' then m:=new.marker;
 else
  if new.key not like 'report:%' then return new; end if;
  m:=substring(new.key from 8);
 end if;
 if not (m ~ '^(ME|AI16|CMI|MP|BRI)-[0-9]{8}-[0-9]{4}$' and split_part(m,'-',2)>='20261217') then return new; end if;
 select * into j from pareto_research_private.delivery_jobs where marker=m;
 if not found or j.draft_frozen_at is null or j.frozen_report is null or j.state not in ('READY','RETRY','DELIVERED') then
  raise exception 'SCHEDULED_HANDOFF_REQUIRED' using errcode='23514';
 end if;
 if tg_table_name='pareto_research_report_index' then
  metadata:=jsonb_build_object('marker',new.marker,'lane',new.lane,'report_day',new.report_day::text,'status',new.status,'title',new.title,'report_url',new.report_url,'summary',new.summary,'limitations',new.limitations);
  if metadata is distinct from j.frozen_report or not exists(select 1 from public.pareto_research_display d where d.key='report:'||m and d.body=j.frozen_body) then
   raise exception 'SCHEDULED_HANDOFF_MISMATCH' using errcode='23514';
  end if;
 else
  if (new.payload-'review_candidates') is distinct from j.draft_metadata then raise exception 'SCHEDULED_HANDOFF_MISMATCH' using errcode='23514'; end if;
  -- The existing index sync trigger issues an INSERT ... ON CONFLICT UPDATE
  -- without a body. Permit its null insert proposal only over an exact existing body.
  if new.body is distinct from j.frozen_body and not (tg_op='INSERT' and new.body is null and exists(select 1 from public.pareto_research_display d where d.key=new.key and d.body=j.frozen_body)) then
   raise exception 'SCHEDULED_HANDOFF_MISMATCH' using errcode='23514';
  end if;
 end if;
 return new;
end $$;
revoke all on function pareto_research_private.require_scheduled_report_handoff() from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.require_scheduled_report_handoff() to service_role;
create trigger pareto_scheduled_handoff_index before insert or update on public.pareto_research_report_index for each row execute function pareto_research_private.require_scheduled_report_handoff();
create trigger pareto_scheduled_handoff_display before insert or update on public.pareto_research_display for each row execute function pareto_research_private.require_scheduled_report_handoff();

-- Early warning separate from the existing 90-minute delivery grace.
-- Ten minutes after nominal slot is a warning, not proof of scheduler failure.
create view pareto_research_private.delivery_checkpoint_health with (security_invoker=true) as
select j.marker,j.lane,j.report_day,j.due_at-interval '90 minutes' scheduled_for,
 least(j.due_at-interval '80 minutes',case when j.marker ~ '^(MP|BRI)-[0-9]{8}-(0940|0945)$' then (j.report_day+time '10:00') at time zone 'Asia/Kuala_Lumpur' else j.due_at end) checkpoint_target,
 j.draft_frozen_at,j.archive_error_code,j.archive_checked_at,j.state,
 case when j.state='DELIVERED' then 'DELIVERED'
 when j.draft_frozen_at is not null then 'CHECKPOINT_PRESENT'
 when j.frozen_report is not null then 'LEGACY_ARCHIVE_QUEUED'
 when j.due_at is null then 'NO_SCHEDULE'
 when now()>=least(j.due_at-interval '80 minutes',case when j.marker ~ '^(MP|BRI)-[0-9]{8}-(0940|0945)$' then (j.report_day+time '10:00') at time zone 'Asia/Kuala_Lumpur' else j.due_at end) then 'CHECKPOINT_LATE'
 when now()>=j.due_at-interval '90 minutes' then 'CHECKPOINT_DUE'
 else 'NOT_DUE' end checkpoint_status
from pareto_research_private.delivery_jobs j where j.due_at is not null;

-- A known recent project-wide Google Docs quota response is a shared
-- stop signal, not evidence that every report has itself failed.
create view pareto_research_private.archive_quota_health with (security_invoker=true) as
select max(archive_checked_at) filter(where archive_error_code='ARCHIVE_QUOTA') last_observed_quota,
 max(archive_checked_at) filter(where archive_error_code='ARCHIVE_QUOTA')+interval '5 minutes' retry_not_before,
 case when coalesce(max(archive_checked_at) filter(where archive_error_code='ARCHIVE_QUOTA')+interval '5 minutes'>now(),false) then 'COOLDOWN' else 'NO_RECENT_QUOTA_OBSERVED' end status
from pareto_research_private.delivery_jobs;
revoke all on pareto_research_private.delivery_checkpoint_health,pareto_research_private.archive_quota_health from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.delivery_checkpoint_health,pareto_research_private.archive_quota_health to service_role;
