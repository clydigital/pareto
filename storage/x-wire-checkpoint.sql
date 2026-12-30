-- X-Wire historical checkpoints. No new collector, public access, provider calls
-- or changes to the dashboard/outbox. Install after storage/x-wire-lane.sql.
begin;
create table pareto_research_private.xwire_checkpoint (
 post_id text primary key check(post_id ~ '^[0-9]{6,25}$'),
 handle text not null check(handle ~ '^[A-Za-z0-9_]{1,15}$'),
 original_url text not null check(original_url='https://x.com/'||handle||'/status/'||post_id),
 published_at timestamptz not null,
 retrieved_at timestamptz not null,
 saved_at timestamptz not null default clock_timestamp(),
 source text not null check(source in ('HOSTED_FX','MANUAL_FX')),
 cache_revision bigint,
 topic text not null check(topic in ('ENERGY','POLICY','EARNINGS','RATES','INFLATION','GROWTH','RISK','OTHER')),
 note text check(length(note)<=300),
 photos text[] not null default '{}',
 check(cardinality(photos)<=2),
 check(published_at<=retrieved_at and retrieved_at<=saved_at),
 check((source='HOSTED_FX' and cache_revision>=0 and cache_revision is not null and note is null)
    or (source='MANUAL_FX' and cache_revision is null and length(trim(note))>0 and note is not null))
);
create index xwire_checkpoint_recent on pareto_research_private.xwire_checkpoint(published_at desc,post_id);
alter table pareto_research_private.xwire_checkpoint enable row level security;
revoke all on pareto_research_private.xwire_checkpoint from public,anon,authenticated,service_role,pareto_research_worker,pareto_research_reader;

-- Topic labels are search hints, not verified data. Do not archive provider text.
create function pareto_research_private.xwire_topic(t text) returns text
language sql immutable strict set search_path='' as $$
 select case
  when t ~* '\m(oil|crude|brent|wti|opec|eia|refinery|hormuz|spr|tankers?)\M' then 'ENERGY'
  when t ~* '\m(tariffs?|sanctions?|export controls?|hearings?|testimony|regulators?|fomc|fed decision|central bank|rate cuts?|rate hikes?)\M' then 'POLICY'
  when t ~* '\m(earnings|guidance|revenue|eps|profit warning)\M' then 'EARNINGS'
  when t ~* '\m(inflation|pce|cpi|ppi|prices paid)\M' then 'INFLATION'
  when t ~* '\m(yields?|treasur(y|ies)|bonds?|rates?|dxy|dollar|fx|sofr)\M' then 'RATES'
  when t ~* '\m(gdp|pmi|payrolls?|jobs?|unemployment|housing|households?|retail sales|consumer|spending|savings)\M' then 'GROWTH'
  when t ~* '\m(gold|spx|s&p|nasdaq|semiconductors?|breadth|equities|credit|margin debt|stocks?|risk appetite)\M' then 'RISK'
  else 'OTHER' end
$$;

-- Bound the work to the already validated hosted cache. Skip malformed records;
-- preserve the first observation on retries, overlapping pages and replays.
create function pareto_research_private.xwire_capture(feed jsonb, rev bigint) returns integer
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

-- Isolate failures from mandatory market data commits. A warning plus a
-- missing checkpoint is observable; the next changed feed can replay it.
create function pareto_research_private.xwire_after_cache() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform pareto_research_private.xwire_capture(new.payload->'xHosted',new.revision);
 return new;
exception when others then
 raise warning 'X-Wire checkpoint failed (SQLSTATE %)',sqlstate;
 return new;
end
$$;
revoke all on function pareto_research_private.xwire_after_cache(),
 pareto_research_private.xwire_topic(text),pareto_research_private.xwire_capture(jsonb,bigint)
 from public,anon,authenticated,service_role,pareto_research_worker,pareto_research_reader;

-- Never dispatch a new provider request. A successful HTTP call is not
-- complete coverage. A new retrieval time is not a new publication time.
create function pareto_research_private.xwire_brief(lane text) returns jsonb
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
revoke all on function pareto_research_private.xwire_brief(text)
 from public,anon,authenticated,service_role,pareto_research_worker,pareto_research_reader;

create trigger xwire_checkpoint_after_cache after update of payload on pareto_research_private.official_cache
 for each row when (new.payload->'xHosted' is distinct from old.payload->'xHosted')
 execute function pareto_research_private.xwire_after_cache();

-- Backfill once from the live private cache; no synthetic time stamps.
select pareto_research_private.xwire_capture(payload->'xHosted',revision)
from pareto_research_private.official_cache where singleton;
commit;
