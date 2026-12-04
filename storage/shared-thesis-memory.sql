-- Bounded owner-only projection of existing historical Bluebelly judgments.
begin;
create table public.pareto_thesis_memory (
 singleton boolean primary key default true check(singleton),
 refreshed_at timestamptz,
 versions jsonb not null default '[]'::jsonb check(jsonb_typeof(versions)='array' and jsonb_array_length(versions)<=300 and octet_length(versions::text)<=1500000),
 regimes jsonb not null default '[]'::jsonb check(jsonb_typeof(regimes)='array' and jsonb_array_length(regimes)<=20)
);
insert into public.pareto_thesis_memory(singleton) values(true);
alter table public.pareto_thesis_memory enable row level security;
revoke all on public.pareto_thesis_memory from public,anon,authenticated,service_role;
grant select on public.pareto_thesis_memory to authenticated,service_role;
grant update(refreshed_at,versions,regimes) on public.pareto_thesis_memory to service_role;
create policy pareto_thesis_owner_read on public.pareto_thesis_memory for select to authenticated using (
 exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=(select auth.uid()))
);
create function public.pareto_cache_thesis_refresh() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare old_at timestamptz; v jsonb; r jsonb; n integer;
begin
 select refreshed_at into old_at from public.pareto_thesis_memory where singleton for update;
 if old_at is not null and old_at>now()-interval '30 minutes' then return jsonb_build_object('status','CACHED');end if;
 with eligible as (
 select id,story_id,version_number,title,thesis,status,market_question,confirmation_trigger,invalidation_trigger,next_catalyst,change_reason,effective_at,created_at,
 row_number() over(partition by story_id order by effective_at desc,version_number desc,id) rn
 from public.story_thesis_versions
 where effective_at<=now() and created_at<=now() and story_id is not null and id is not null and version_number>0
 and length(btrim(coalesce(title,'')))>0 and length(btrim(coalesce(thesis,'')))>0
 ), bounded as (select * from eligible where rn<=6 order by effective_at desc,id limit 300)
 select coalesce(jsonb_agg(jsonb_build_object(
 'id',id,'storyId',story_id,'version',version_number,'title',left(title,200),'thesis',left(thesis,1200),
 'status',coalesce(left(status,40),'unknown'),'question',left(coalesce(nullif(btrim(market_question),''),title),300),
 'confirmation',left(coalesce(confirmation_trigger,''),300),'invalidation',left(coalesce(invalidation_trigger,''),300),
 'nextCatalyst',left(coalesce(next_catalyst,''),300),'changeReason',left(coalesce(change_reason,''),500),
 'asOf',effective_at,'latest',rn=1
 ) order by effective_at desc,id),'[]'::jsonb),count(distinct story_id) into v,n from bounded;
 select coalesce(jsonb_agg(jsonb_build_object('id',regime_id,'versionId',version_id,'mode',projection_mode,'state',left(state,200),'kind',state_kind,'confidence',confidence_label,'asOf',as_of) order by as_of desc),'[]'::jsonb)
 into r from (select * from public.market_regime_current where as_of<=now() order by as_of desc limit 20) q;
 if jsonb_array_length(v)=0 then return jsonb_build_object('status','NO_SOURCE_RECORDS');end if;
 update public.pareto_thesis_memory set refreshed_at=now(),versions=v,regimes=r where singleton;
 return jsonb_build_object('status','REFRESHED','versions',jsonb_array_length(v),'stories',n,'regimes',jsonb_array_length(r));
end
$$;
create function public.pareto_cache_research_context() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('versions',coalesce((select versions from public.pareto_thesis_memory where singleton),'[]'::jsonb),
 'creators',coalesce((select records from public.pareto_creator_feed where singleton),'[]'::jsonb))
$$;
revoke all on function public.pareto_cache_thesis_refresh(),public.pareto_cache_research_context() from public,anon,authenticated;
grant execute on function public.pareto_cache_thesis_refresh(),public.pareto_cache_research_context() to service_role;
commit;
