-- Minimized read-only historical Power Stack decisions; not current advice or allocations.
begin;
create view public.pareto_power_stack_review_archive with (security_invoker=true,security_barrier=true) as
select e.edition_as_of,
 coalesce((select jsonb_agg(jsonb_build_object('ticker',left(a->>'ticker',24),'group',left(a->>'group',24),'asOf',left(a->>'asOf',40),'summary',left(a->>'summary',1200),'condition',left(a->>'condition',600),'watch',left(a->>'watch',600)) order by ord)
 from jsonb_array_elements(case when jsonb_typeof(e.payload->'decisionWatch')='array' then e.payload->'decisionWatch' else '[]'::jsonb end) with ordinality as x(a,ord) where ord<=100),'[]'::jsonb) as decision_watch,
 coalesce((select jsonb_agg(jsonb_build_object('name',left(a->>'name',100),'asOf',left(a->>'asOf',40),'verdict',left(a->>'verdict',120),'why',left(a->>'why',1200)) order by ord)
 from jsonb_array_elements(case when jsonb_typeof(e.payload->'history')='array' then e.payload->'history' else '[]'::jsonb end) with ordinality as x(a,ord) where ord<=100),'[]'::jsonb) as decision_history
from public.power_stack_intelligence_editions e
join public.pareto_dashboard_snapshot d on d.singleton and d.owner_id=e.owner_user_id
where e.owner_user_id=(select auth.uid()) and e.payload->>'contract'='ps-investment-intelligence/1'
order by e.edition_as_of desc,e.created_at desc limit 1;
revoke all on public.pareto_power_stack_review_archive from public,anon,authenticated;
grant select on public.pareto_power_stack_review_archive to authenticated;
commit;
