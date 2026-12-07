-- Chronology is metadata, not evidence time or report identity. Keep the
-- exact atomic-delivery payload and body unchanged. Never expose owner IDs or
-- private document URLs. Existing display-only reports remain clock-unknown.
begin;
alter table public.pareto_research_display add column report_logged_at timestamptz;
create function public.pareto_stamp_report_log_time() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 new.report_logged_at:=null;
 if new.key not like 'report:%' then return new;end if;
 select i.created_at into new.report_logged_at
 from public.pareto_research_report_index i
 join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=i.owner_id
 where new.key='report:'||i.marker
 and new.payload->>'marker'=i.marker
 and new.payload->>'lane'=i.lane
 and new.payload->>'report_day'=i.report_day::text
 and new.payload->>'status'=i.status
 and new.payload->>'title'=i.title
 and new.payload->>'summary'=i.summary
 and new.payload->>'limitations'=i.limitations
 and i.created_at<=now();
 return new;
end $$;
revoke all on function public.pareto_stamp_report_log_time() from public,anon,authenticated;
grant execute on function public.pareto_stamp_report_log_time() to service_role;
create trigger pareto_report_log_time before insert or update on public.pareto_research_display
for each row execute function public.pareto_stamp_report_log_time();
-- Backfill only the known index clocks, without changing updated_at or body.
update public.pareto_research_display set report_logged_at=null where key like 'report:%';
create index pareto_report_display_log_order on public.pareto_research_display
 ((payload->>'lane'),(payload->>'report_day') desc,report_logged_at desc nulls last,key)
 where key like 'report:%';
commit;
