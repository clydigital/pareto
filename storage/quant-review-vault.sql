-- Manual Quant review vault. No collector or scheduled write access.
create table if not exists public.pareto_quant_review_vault (
 owner_id uuid not null references auth.users(id) on delete cascade,
 study_id text not null check (study_id ~ '^[A-Z0-9][A-Za-z0-9_-]{2,119}),
 review_key text not null check (review_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$'),
 title text not null check (length(title) between 1 and 200),
 stage text not null check (stage in ('REGISTERED_NOT_TESTED','BLOCKED','MEASURED_UNQUALIFIED','REPLICATED','VALIDATED','REJECTED')),
 recorded_at timestamptz not null default clock_timestamp(),
 evidence_date date not null,
 protocol_version text not null check (length(protocol_version) between 1 and 80),
 sample_min integer check (sample_min >= 0),
 gates jsonb not null default '{}'::jsonb check (jsonb_typeof(gates)='object' and octet_length(gates::text)<=4000),
 summary text not null check (length(summary) between 1 and 2000),
 blockers text[] not null default '{}' check (cardinality(blockers)<=20 and octet_length(blockers::text)<=4000),
 receipt_url text check (length(receipt_url)<=1000 and receipt_url ~ '^https://(docs[.]google[.]com/document/d/|github[.]com/clydigital/pareto/blob/)'),
 primary key(owner_id,study_id,review_key),
 constraint quant_review_replication_gate check (stage not in ('REPLICATED','VALIDATED') or
   (receipt_url is not null and gates @> '{"protocol":true,"data":true,"replication":true}'::jsonb)),
 constraint quant_review_validation_gate check (stage <> 'VALIDATED' or
   (sample_min is not null and sample_min>=30 and gates @> '{"protocol":true,"data":true,"replication":true,"benchmark":true,"uncertainty":true,"holdout":true,"manual_review":true}'::jsonb and cardinality(blockers)=0))
);
alter table public.pareto_quant_review_vault enable row level security;
revoke all on public.pareto_quant_review_vault from public,anon,authenticated,service_role;
grant select on public.pareto_quant_review_vault to authenticated;
create policy pareto_quant_review_owner_read on public.pareto_quant_review_vault for select to authenticated using (
 owner_id=(select auth.uid()) and exists(select 1 from public.pareto_dashboard_snapshot s where s.singleton and s.owner_id=(select auth.uid()))
);
create index if not exists pareto_quant_review_owner_time_idx on public.pareto_quant_review_vault(owner_id,recorded_at desc,study_id);
-- Privileged manual administration only. No authenticated or service_role INSERT/UPDATE/DELETE.
),
 review_key text not null check (review_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{2,119}$'),
 title text not null check (length(title) between 1 and 200),
 stage text not null check (stage in ('REGISTERED_NOT_TESTED','BLOCKED','MEASURED_UNQUALIFIED','REPLICATED','VALIDATED','REJECTED')),
 recorded_at timestamptz not null default clock_timestamp(),
 evidence_date date not null,
 protocol_version text not null check (length(protocol_version) between 1 and 80),
 sample_min integer check (sample_min >= 0),
 gates jsonb not null default '{}'::jsonb check (jsonb_typeof(gates)='object' and octet_length(gates::text)<=4000),
 summary text not null check (length(summary) between 1 and 2000),
 blockers text[] not null default '{}' check (cardinality(blockers)<=20 and octet_length(blockers::text)<=4000),
 receipt_url text check (length(receipt_url)<=1000 and receipt_url ~ '^https://(docs[.]google[.]com/document/d/|github[.]com/clydigital/pareto/blob/)'),
 primary key(owner_id,study_id,review_key),
 constraint quant_review_replication_gate check (stage not in ('REPLICATED','VALIDATED') or
   (receipt_url is not null and gates @> '{"protocol":true,"data":true,"replication":true}'::jsonb)),
 constraint quant_review_validation_gate check (stage <> 'VALIDATED' or
   (sample_min is not null and sample_min>=30 and gates @> '{"protocol":true,"data":true,"replication":true,"benchmark":true,"uncertainty":true,"holdout":true,"manual_review":true}'::jsonb and cardinality(blockers)=0))
);
alter table public.pareto_quant_review_vault enable row level security;
revoke all on public.pareto_quant_review_vault from public,anon,authenticated,service_role;
grant select on public.pareto_quant_review_vault to authenticated;
create policy pareto_quant_review_owner_read on public.pareto_quant_review_vault for select to authenticated using (
 owner_id=(select auth.uid()) and exists(select 1 from public.pareto_dashboard_snapshot s where s.singleton and s.owner_id=(select auth.uid()))
);
create index if not exists pareto_quant_review_owner_time_idx on public.pareto_quant_review_vault(owner_id,recorded_at desc,study_id);
-- Privileged manual administration only. No authenticated or service_role INSERT/UPDATE/DELETE.
