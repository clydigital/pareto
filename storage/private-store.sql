-- REVIEW CANDIDATE, not a deployed Supabase migration.
-- Run only in an approved database. The two group roles must not already exist.
begin;
create role pareto_ingest nologin nosuperuser nocreatedb nocreaterole nobypassrls;
create role pareto_reader nologin nosuperuser nocreatedb nocreaterole nobypassrls;
create schema pareto_private;
revoke all on schema pareto_private from public;
grant usage on schema pareto_private to pareto_ingest, pareto_reader;
create table pareto_private.candle_versions (
 id text primary key check (id ~ '^[0-9a-f]{64}$'),
 symbol text not null, source text not null, basis text not null,
 session date not null, retrieved_at timestamptz not null,
 close numeric not null check (close > 0),
 open numeric, high numeric, low numeric, volume numeric,
 check ((open is null and high is null and low is null) or
 (open is not null and high is not null and low is not null and low > 0 and low <= least(open,close) and high >= greatest(open,close))),
 check (volume is null or volume >= 0)
);
create index candle_lookup on pareto_private.candle_versions(symbol,source,basis,session desc);
create table pareto_private.collection_runs (
 id uuid primary key, as_of timestamptz not null,
 expected_session date not null, status text not null check(status in ('COMPLETE','PARTIAL','UNAVAILABLE')),
 receipt jsonb not null check(jsonb_typeof(receipt)='object')
);
alter table pareto_private.candle_versions enable row level security;
alter table pareto_private.collection_runs enable row level security;
revoke all on all tables in schema pareto_private from public;
grant select,insert on pareto_private.candle_versions,pareto_private.collection_runs to pareto_ingest;
grant select on pareto_private.candle_versions,pareto_private.collection_runs to pareto_reader;
create policy ingest_candles_read on pareto_private.candle_versions for select to pareto_ingest using (true);
create policy ingest_candles_write on pareto_private.candle_versions for insert to pareto_ingest with check (true);
create policy ingest_runs_read on pareto_private.collection_runs for select to pareto_ingest using (true);
create policy ingest_runs_write on pareto_private.collection_runs for insert to pareto_ingest with check (true);
create policy reader_candles on pareto_private.candle_versions for select to pareto_reader using (true);
create policy reader_runs on pareto_private.collection_runs for select to pareto_reader using (true);
commit;
-- Do not grant either group role to anon, authenticated, or existing service users.
-- Provision dedicated login roles separately after checking effective inherited grants.
