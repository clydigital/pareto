begin;
create or replace view public.pareto_equity_review_sources with (security_invoker=true) as
with candidates as (
 select p.key,c,dense_rank() over(partition by c->>'instrument',c->>'horizon' order by
 case when pg_input_is_valid(c->>'asOf','timestamp with time zone') then (c->>'asOf')::timestamptz end desc) as rank
 from public.pareto_research_display p
 cross join lateral jsonb_array_elements(case when jsonb_typeof(p.payload->'review_candidates')='array' then p.payload->'review_candidates' else '[]'::jsonb end) c
 where p.key like 'report:%' and p.payload->>'lane' in ('AI16','INVESTIGATION','EVENTS')
 and p.payload->>'status' in ('PARTIAL','LIMITED','RECOVERED','COMPLETE') and p.body is not null
 and c->>'kind'='EQUITY' and ((c->>'instrument' ~ '^US:[A-Z][A-Z0-9.-]{0,15}
 and c->>'horizon' in ('1–5 sessions','2–6 weeks','3–6 months')
 and c->>'asOf' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
 and case when pg_input_is_valid(c->>'asOf','timestamp with time zone') then (c->>'asOf')::timestamptz<=now() else false end
), chosen as (select distinct key from candidates where rank=1)
select p.key,p.payload,p.updated_at from public.pareto_research_display p join chosen using(key);
revoke all on public.pareto_equity_review_sources from public,anon,authenticated,service_role;
grant select on public.pareto_equity_review_sources to anon,authenticated,service_role;
commit; and c->>'instrument' not in ('US:TNB','US:TENAGA','US:YTLPOWR','US:YTLPOWER','US:DAYANG','US:XAUUSD')) or c->>'instrument' in ('MY:5347','MY:6742','MY:5141'))
 and c->>'horizon' in ('1–5 sessions','2–6 weeks','3–6 months')
 and c->>'asOf' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
 and case when pg_input_is_valid(c->>'asOf','timestamp with time zone') then (c->>'asOf')::timestamptz<=now() else false end
), chosen as (select distinct key from candidates where rank=1)
select p.key,p.payload,p.updated_at from public.pareto_research_display p join chosen using(key);
revoke all on public.pareto_equity_review_sources from public,anon,authenticated,service_role;
grant select on public.pareto_equity_review_sources to anon,authenticated,service_role;
commit;