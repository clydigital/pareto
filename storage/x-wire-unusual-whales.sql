-- Existing installations: preserve grants, trigger, lease and 150-post limit.
create or replace function public.pareto_cache_commit_x(p_lease uuid,p_revision bigint,p_x_hosted jsonb,p_x_wire jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; s jsonb;
begin
 if jsonb_typeof(p_x_hosted) is distinct from 'object' or jsonb_typeof(p_x_wire) is distinct from 'object'
 or octet_length(p_x_hosted::text)>250000 or octet_length(p_x_wire::text)>250000
 or jsonb_typeof(p_x_hosted->'posts') is distinct from 'array' or jsonb_typeof(p_x_hosted->'attempts') is distinct from 'array'
 or p_x_hosted->'posts' is distinct from p_x_wire->'posts' or p_x_hosted->'attempts' is distinct from p_x_wire->'attempts'
 or p_x_wire->>'verifiedCount' is distinct from '0'
 or coalesce(p_x_wire->>'status','') not in ('UNAVAILABLE','DISCOVERY_PREVIEW','STALE_PREVIEW') then raise exception 'Invalid X cache';end if;
 if jsonb_array_length(p_x_hosted->'posts')>150 or jsonb_array_length(p_x_hosted->'attempts')>16 then raise exception 'X cache limit';end if;
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found or c.lease is distinct from p_lease or c.revision is distinct from p_revision or c.lease_until is null or c.lease_until<=now() then raise exception 'X lease rejected';end if;
 select snapshot into s from public.pareto_dashboard_snapshot where singleton and revision=p_revision;
 if s is null then raise exception 'Dashboard revision mismatch';end if;
 return public.pareto_cache_commit_dashboard(p_lease,p_revision,jsonb_set(c.payload,'{xHosted}',p_x_hosted,true),jsonb_set(s,'{xWire}',p_x_wire,true));
end
$$;

create or replace function pareto_research_private.xwire_capture(feed jsonb, rev bigint) returns integer
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 if jsonb_typeof(feed->'posts') is distinct from 'array' or rev is null or rev<0 then return 0; end if;
 if jsonb_array_length(feed->'posts')>150 then return 0; end if;
 with valid as materialized (
   select p, (p->>'publishedAt')::timestamptz pub, (p->>'retrievedAt')::timestamptz seen
   from jsonb_array_elements(feed->'posts') p
   where p->>'provider'='FxEmbed' and p->>'attribution'='THIRD_PARTY_ONLY'
     and p->>'id' ~ '^[0-9]{6,25}$'
     and lower(p->>'handle') in ('hfi_research','oilandenergy','hormuzreport','thestudyofwar',
       'currentreport1','arena','kobeissiletter','firstsquawk','zerohedge','tgletter',
       'macropaperr','oddstats','drjstrategy','saraeisen','lizannsonders','unusual_whales')
     and p->>'url'='https://x.com/'||(p->>'handle')||'/status/'||(p->>'id')
     and jsonb_typeof(p->'text')='string' and length(btrim(p->>'text')) between 1 and 300
     and p->>'publishedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
     and p->>'retrievedAt' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
     and pg_input_is_valid(p->>'publishedAt','timestamptz') and pg_input_is_valid(p->>'retrievedAt','timestamptz')
 )
 insert into pareto_research_private.xwire_checkpoint(post_id,handle,original_url,published_at,retrieved_at,source,cache_revision,topic,photos)
 select p->>'id',p->>'handle',p->>'url',pub,seen,'HOSTED_FX',rev,
   pareto_research_private.xwire_topic(regexp_replace(p->>'text','https?://[^[:space:]]+','','gi')),
   array(select distinct v->>'url' from jsonb_array_elements(
     case when jsonb_typeof(p->'visualCandidates')='array' then p->'visualCandidates' else '[]'::jsonb end) v
     where v->>'scope'='POST_ATTACHMENT' and v->>'status'='UNVERIFIED_LINK'
     and v->>'url' ~ '^https://pbs[.]twimg[.]com/media/[A-Za-z0-9_-]{1,120}[.](jpg|jpeg|png|webp)([?]name=orig)?$'
     order by 1 limit 2)
 from valid where pub<=seen and seen<=clock_timestamp()
 on conflict (post_id) do nothing;
 get diagnostics n = row_count;
 return n;
end
$$;

create or replace function pareto_research_private.xwire_brief(lane text) returns jsonb
language sql stable security invoker set search_path='' as $$
 with feed as materialized (
  select revision, payload->'xHosted' as h, x_attempt_at
  from pareto_research_private.official_cache where singleton
 ), checks as materialized (
  select lower(a->>'handle') as handle,a->>'status' as status,
    case when pg_input_is_valid(a->>'asOf','timestamptz') then (a->>'asOf')::timestamptz end as checked
  from feed, jsonb_array_elements(case when jsonb_typeof(h->'attempts')='array' then h->'attempts' else '[]'::jsonb end) a
 ), posts as materialized (
  select p from feed, jsonb_array_elements(case when jsonb_typeof(h->'posts')='array' then h->'posts' else '[]'::jsonb end) p
 ), matched as (
  select c.post_id,c.original_url,c.published_at,c.retrieved_at,c.topic,
    a.status,a.checked, p->>'text' as excerpt
  from posts join pareto_research_private.xwire_checkpoint c on c.post_id=p->>'id'
   and c.original_url=p->>'url' and c.source='HOSTED_FX'
   and c.published_at=case when pg_input_is_valid(p->>'publishedAt','timestamptz') then (p->>'publishedAt')::timestamptz end
  join checks a on a.handle=lower(c.handle)

  where c.published_at between statement_timestamp()-interval '12 hours' and statement_timestamp()
    and a.checked between statement_timestamp()-interval '12 hours' and statement_timestamp()
    and a.status in ('PARTIAL','PREVIEW')
    and p->>'provider'='FxEmbed' and p->>'attribution'='THIRD_PARTY_ONLY'
    and length(p->>'text') between 1 and 300
    and case lane when 'EVENTS' then c.topic in ('POLICY','EARNINGS','ENERGY')
      when 'MACRO' then c.topic in ('RATES','INFLATION','GROWTH','RISK') else false end
 ), ranked as (
  select *, row_number() over (partition by topic order by published_at desc,post_id desc) as rn
  from matched
 ), chosen as (
  select original_url,published_at,retrieved_at,topic,status,excerpt
  from ranked order by rn, published_at desc,post_id desc limit 3
 )
 select jsonb_build_object('lane',lane,'as_of',statement_timestamp(),'revision',(select revision from feed),
  'last_attempt',(select x_attempt_at from feed),'basis','UNVERIFIED_DISCOVERY_ONLY',
  'coverage',jsonb_build_object('expected',16,'checked',count(*) filter (where checked between statement_timestamp()-interval '12 hours' and statement_timestamp()),
    'partial',count(*) filter (where status='PARTIAL'),'unavailable',count(*) filter (where status in ('UNAVAILABLE','DEFERRED')),
    'latest_publication',(select max(p->>'publishedAt') from posts),
    'retained',(select count(*) from posts),
    'checkpointed',(select count(*) from posts join pareto_research_private.xwire_checkpoint c on c.post_id=p->>'id' and c.original_url=p->>'url')),
  'leads',coalesce((select jsonb_agg(to_jsonb(t) order by t.published_at desc) from chosen t),'[]'::jsonb))
 from checks
$$;
