begin;
create view public.pareto_compass_review_sources with (security_invoker=true) as
with candidates as (
 select p.key,c,
 dense_rank() over(partition by c->>'instrument',c->>'horizon' order by c->>'asOf' desc) as rank
 from public.pareto_research_display p
 cross join lateral jsonb_array_elements(case when jsonb_typeof(p.payload->'review_candidates')='array' then p.payload->'review_candidates' else '[]'::jsonb end) c
 where p.key like 'report:%' and p.payload->>'lane'='INVESTIGATION'
 and p.payload->>'status' in ('PARTIAL','LIMITED','RECOVERED','COMPLETE')
 and p.body is not null
 and c->>'kind'='MARKET'
 and c->>'instrument' in ('XAUUSD','SPX','NDX','SEMIS','USDJPY','EURUSD')
 and c->>'horizon' in ('1–5 sessions','2–6 weeks','3–6 months')
 and c->>'asOf' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
 and pg_input_is_valid(c->>'asOf','timestamp with time zone')
 and case when pg_input_is_valid(c->>'asOf','timestamp with time zone') then (c->>'asOf')::timestamptz<=now() else false end
), chosen as (
 select distinct key from candidates where rank=1
)
select p.key,p.payload,p.body,p.updated_at from public.pareto_research_display p join chosen using(key);
revoke all on public.pareto_compass_review_sources from public,anon,authenticated,service_role;
grant select on public.pareto_compass_review_sources to anon,authenticated,service_role;
commit;