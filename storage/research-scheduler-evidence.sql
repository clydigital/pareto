-- Independent scheduler evidence and exact legacy-display preservation.
-- This does not publish or create external archives.
create table pareto_research_private.scheduler_run_evidence (
 run_id uuid primary key,
 prefix text not null check(prefix in ('ME','AI16','CMI','MP','BRI')),
 scheduled_for timestamptz not null,
 recorded_status text not null check(recorded_status in ('in_progress','completed','failed','no_update')),
 started_at timestamptz not null,
 completed_at timestamptz,
 observed_at timestamptz not null default now(),
 check(completed_at is null or completed_at>=started_at)
);
alter table pareto_research_private.scheduler_run_evidence enable row level security;
revoke all on pareto_research_private.scheduler_run_evidence from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert,update on pareto_research_private.scheduler_run_evidence to service_role;
create index scheduler_run_slot_idx on pareto_research_private.scheduler_run_evidence(prefix,scheduled_for,observed_at desc);

create view pareto_research_private.delivery_execution_health with (security_invoker=true) as
select h.*,r.recorded_status as scheduler_status,r.scheduled_for,r.started_at,r.completed_at,r.observed_at,
case when h.health='OVERDUE_NO_CHECKPOINT' then
 case when r.recorded_status='completed' then 'COMPLETED_WITHOUT_CHECKPOINT'
 when r.recorded_status='failed' then 'RUN_FAILED_WITHOUT_CHECKPOINT'
 when r.recorded_status='no_update' then 'RUN_NO_UPDATE_WITHOUT_CHECKPOINT'
 when r.recorded_status='in_progress' then 'RUN_OVERDUE_IN_PROGRESS'
 else 'RUN_UNOBSERVED' end
 else h.health end as execution_health
from pareto_research_private.delivery_health h
left join lateral (
 select e.* from pareto_research_private.scheduler_run_evidence e
 where e.prefix=split_part(h.marker,'-',1)
 and h.marker=e.prefix||'-'||to_char(e.scheduled_for at time zone 'Asia/Kuala_Lumpur','YYYYMMDD-HH24MI')
 order by e.observed_at desc,e.started_at desc,e.run_id desc limit 1
) r on true;
revoke all on pareto_research_private.delivery_execution_health from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.delivery_execution_health to service_role;

-- Preserve exact retained public projection, including historical candidate arrays.
-- The snapshot is not proof of original archive or full research content.
create table pareto_research_private.legacy_display_recovery (
 marker text primary key,
 retained_payload jsonb not null,
 retained_body text not null check(char_length(retained_body)>0),
 retained_display_updated_at timestamptz,
 captured_at timestamptz not null default now(),
 provenance text not null default 'RETAINED_DISPLAY_ONLY' check(provenance='RETAINED_DISPLAY_ONLY')
);
alter table pareto_research_private.legacy_display_recovery enable row level security;
revoke all on pareto_research_private.legacy_display_recovery from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert on pareto_research_private.legacy_display_recovery to service_role;
insert into pareto_research_private.legacy_display_recovery(marker,retained_payload,retained_body,retained_display_updated_at)
select substring(d.key from 8),d.payload,d.body,d.updated_at
from public.pareto_research_display d
join pareto_research_private.delivery_jobs j on d.key='report:'||j.marker
where j.state='BLOCKED' and j.error_code='ARCHIVE_UNVERIFIED_DISPLAY_ONLY'
and nullif(btrim(d.body),'') is not null
and not exists(select 1 from public.pareto_research_report_index i where i.marker=j.marker)
on conflict(marker) do nothing;
