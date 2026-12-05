-- Immutable, owner-only approved research editions; independent of collector revisions.
begin;
create table public.pareto_research_editions (
 owner_id uuid not null references auth.users(id) on delete cascade,
 edition_id text not null check(edition_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$' and lower(edition_id)<>'latest'),
 as_of timestamptz not null,
 published_at timestamptz not null default now(),
 edition_hash text not null check(edition_hash ~ '^[a-f0-9]{64}$'),
 edition jsonb not null check(jsonb_typeof(edition)='object' and octet_length(edition::text)<=100000),
 primary key(owner_id,edition_id),
 unique(owner_id,as_of),
 check(as_of<=published_at),
 check(edition->>'editionId' is not distinct from edition_id)
);
alter table public.pareto_research_editions enable row level security;
revoke all on public.pareto_research_editions from public,anon,authenticated,service_role;
grant select on public.pareto_research_editions to authenticated,service_role;
grant insert on public.pareto_research_editions to service_role;
create policy pareto_research_edition_owner_read on public.pareto_research_editions for select to authenticated
 using(owner_id=(select auth.uid()) and exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=(select auth.uid())));
-- Producer must pass the canonical TypeScript validator before invoking this service-only RPC.
-- Database additionally fences identity, size, timestamps, complete slot count and monotonic publication.
create function public.pareto_publish_research_edition(p_edition jsonb,p_hash text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare uid uuid; eid text; stamp timestamptz; prior public.pareto_research_editions%rowtype;
begin
 select owner_id into uid from public.pareto_dashboard_snapshot where singleton;
 if uid is null then raise exception 'Owner not bound'; end if;
 if p_edition is null or jsonb_typeof(p_edition)<>'object' or octet_length(p_edition::text)>100000
 or p_edition->>'version' is distinct from '2' or p_hash is null or p_hash !~ '^[a-f0-9]{64}$'
 or jsonb_typeof(p_edition->'assessments') is distinct from 'array'
 or jsonb_typeof(p_edition->'unavailable') is distinct from 'array' then raise exception 'Invalid edition envelope';end if;
 if jsonb_array_length(p_edition->'assessments')+jsonb_array_length(p_edition->'unavailable')<>18 then raise exception 'Incomplete edition';end if;
 if exists(select 1 from jsonb_array_elements((p_edition->'assessments')||(p_edition->'unavailable')) a
   where jsonb_typeof(a)<>'object' or coalesce(a->>'market','') not in ('XAUUSD','SPX','NDX','SEMIS','USDJPY','EURUSD')
     or coalesce(a->>'horizon','') not in ('1–5 sessions','2–6 weeks','3–6 months'))
 or (select count(distinct (a->>'market',a->>'horizon')) from jsonb_array_elements((p_edition->'assessments')||(p_edition->'unavailable')) a)<>18
 then raise exception 'Invalid or duplicate research slot';end if;
 if exists(select 1 from jsonb_array_elements(p_edition->'unavailable') a
   where coalesce(length(btrim(a->>'reason')),0)=0 or length(a->>'reason')>300)
 then raise exception 'Invalid unavailable reason';end if;
 eid=p_edition->>'editionId';stamp=(p_edition->>'asOf')::timestamptz;
 if eid is null or eid !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$' or lower(eid)='latest' or stamp is null or stamp>now() then raise exception 'Invalid edition identity';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,5101));
 select * into prior from public.pareto_research_editions where owner_id=uid and edition_id=eid;
 if found then
  if prior.edition_hash=p_hash and prior.edition=p_edition then return jsonb_build_object('status','ALREADY_PUBLISHED','editionId',eid,'hash',p_hash);end if;
  raise exception 'Edition identity conflict';
 end if;
 if exists(select 1 from public.pareto_research_editions where owner_id=uid and as_of>=stamp) then raise exception 'Older or conflicting edition';end if;
 insert into public.pareto_research_editions(owner_id,edition_id,as_of,edition_hash,edition) values(uid,eid,stamp,p_hash,p_edition);
 return jsonb_build_object('status','PUBLISHED','editionId',eid,'hash',p_hash);
end $$;
revoke all on function public.pareto_publish_research_edition(jsonb,text) from public,anon,authenticated;
grant execute on function public.pareto_publish_research_edition(jsonb,text) to service_role;
commit;
