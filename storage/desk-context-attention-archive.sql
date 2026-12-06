begin;
create view public.pareto_desk_context with (security_invoker=true) as
select key,payload from public.pareto_research_display
where key in ('context','thesis','edition','power-stack','creator-recovered')
union all
select 'attention'::text,jsonb_build_object('version',1,'reports',coalesce(jsonb_agg(jsonb_build_object('key',key,'marker',payload->>'marker','lane',payload->>'lane','status',payload->>'status','report_day',payload->>'report_day','handoff',handoff) order by report_day desc,updated_at desc,key),'[]'::jsonb))
from (
 select key,payload,updated_at,payload->>'report_day' as report_day,split_part(body,E'\n\nPARETO_ATTENTION_V1\n',2) as handoff
 from public.pareto_research_display
 where key like 'report:%' and key='report:'||(payload->>'marker')
 and payload->>'lane' in ('INVESTIGATION','MACRO','AI16','EVENTS','CREATOR')
 and payload->>'status' in ('PARTIAL','LIMITED','RECOVERED','COMPLETE')
 and payload->>'report_day' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 and strpos(body,E'\n\nPARETO_ATTENTION_V1\n')>1
 and length(split_part(body,E'\n\nPARETO_ATTENTION_V1\n',2)) between 1 and 22000
 and length(body)-length(replace(body,E'\n\nPARETO_ATTENTION_V1\n',''))=length(E'\n\nPARETO_ATTENTION_V1\n')
 and pg_input_is_valid(split_part(body,E'\n\nPARETO_ATTENTION_V1\n',2),'jsonb')
 order by payload->>'report_day' desc,updated_at desc,key limit 30
) eligible;
revoke all on public.pareto_desk_context from public,anon,authenticated,service_role;
grant select on public.pareto_desk_context to anon,authenticated,service_role;
commit;
