-- Private research report pointers. This is not the official market snapshot,
-- a raw research store, or a model-generated/approved market-bias edition.
begin;
create table public.pareto_research_report_index (
  owner_id uuid not null references auth.users(id) on delete cascade,
  marker text not null check (marker ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'),
  lane text not null check (lane in ('MACRO','AI16','CREATOR','INVESTIGATION','EVENTS')),
  report_day date not null,
  status text not null check (status in ('PARTIAL','RECOVERED','LIMITED','COMPLETE','UNAVAILABLE')),
  title text not null check (char_length(title) between 1 and 200),
  report_url text not null check (report_url ~ '^https://docs[.]google[.]com/document/d/[A-Za-z0-9_-]{10,150}/edit$'),
  summary text not null check (char_length(summary) between 1 and 1200),
  limitations text not null check (char_length(limitations) between 1 and 1200),
  created_at timestamptz not null default now(),
  primary key(owner_id,marker)
);
alter table public.pareto_research_report_index enable row level security;
revoke all on table public.pareto_research_report_index from public, anon, authenticated;
grant select on table public.pareto_research_report_index to authenticated;
create policy pareto_research_report_owner_read on public.pareto_research_report_index
for select to authenticated using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.pareto_dashboard_snapshot s
    where s.singleton and s.owner_id = (select auth.uid())
  )
);
create index pareto_research_report_owner_date on public.pareto_research_report_index(owner_id,report_day desc,created_at desc);
commit;
