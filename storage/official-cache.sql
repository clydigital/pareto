-- Portable isolated persistence schema; no application-wide credentials.
begin;
create role pareto_research_worker nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create role pareto_research_reader nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema pareto_research_private;
revoke all on schema pareto_research_private from public;
grant usage on schema pareto_research_private to pareto_research_worker,pareto_research_reader;
create table pareto_research_private.official_cache (
 singleton boolean primary key default true check(singleton),
 revision bigint not null default 0 check(revision>=0),
 payload jsonb not null default '{}'::jsonb check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=5500000),
 last_attempt_at timestamptz,
 committed_at timestamptz,
 lease uuid,
 lease_until timestamptz,
 check((lease is null)=(lease_until is null))
);
insert into pareto_research_private.official_cache(singleton) values(true);
alter table pareto_research_private.official_cache enable row level security;
revoke all on pareto_research_private.official_cache from public;
grant select on pareto_research_private.official_cache to pareto_research_worker,pareto_research_reader;
grant update(revision,payload,last_attempt_at,committed_at,lease,lease_until) on pareto_research_private.official_cache to pareto_research_worker;
create policy worker_read on pareto_research_private.official_cache for select to pareto_research_worker using(singleton);
create policy worker_update on pareto_research_private.official_cache for update to pareto_research_worker using(singleton) with check(singleton);
create policy reader_read on pareto_research_private.official_cache for select to pareto_research_reader using(singleton);
commit;
-- Roles remain NOLOGIN until effective privileges and credentials are reviewed.
-- Never grant them to anon, authenticated, service_role or another application.
