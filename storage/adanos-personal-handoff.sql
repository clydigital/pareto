-- Optional personal-only Adanos handoff. Independent of market cache revision/lease.
begin;
create table public.pareto_adanos_personal (
 singleton boolean primary key default true check(singleton),
 owner_id uuid not null references auth.users(id) on delete cascade,
 captured_at timestamptz not null,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=48000)
);
alter table public.pareto_adanos_personal enable row level security;
revoke all on public.pareto_adanos_personal from public,anon,authenticated,service_role;
grant select(payload) on public.pareto_adanos_personal to authenticated;
grant select,insert,update on public.pareto_adanos_personal to service_role;
create policy pareto_adanos_owner_read on public.pareto_adanos_personal for select to authenticated
 using(owner_id=(select auth.uid()) and exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=(select auth.uid())));
create function public.pareto_store_adanos_personal(p_packet jsonb) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='10s' as $$
declare uid uuid; x jsonb; captured timestamptz; t timestamptz; f date; e date; k text; keys text[]:='{}'; prev public.pareto_adanos_personal%rowtype;
begin
 if jsonb_typeof(p_packet) is distinct from 'object' or octet_length(p_packet::text)>48000
 or p_packet->'version' is distinct from '1'::jsonb or p_packet->'licensedForPrivateDisplay' is distinct from 'true'::jsonb
 or exists(select 1 from jsonb_object_keys(p_packet) a where a not in ('version','licensedForPrivateDisplay','rows'))
 or jsonb_typeof(p_packet->'rows') is distinct from 'array' then raise exception 'INVALID_ADANOS_PACKET';end if;
 if jsonb_array_length(p_packet->'rows') not between 1 and 50 then raise exception 'INVALID_ADANOS_COUNT';end if;
 for x in select value from jsonb_array_elements(p_packet->'rows') loop
  if jsonb_typeof(x) is distinct from 'object' then raise exception 'INVALID_ADANOS_ROW';end if;
  if exists(select 1 from jsonb_object_keys(x) a where a not in ('symbol','source','from','to','retrievedAt','mentions','buzz','sentiment','bullishPct','bearishPct','trend'))
   or not coalesce((x->>'symbol')~'^[A-Z][A-Z0-9.\-]{0,14}$',false)
   or coalesce(x->>'source','') not in ('reddit','x','news') or coalesce(x->>'trend','') not in ('rising','falling','stable')
   or not coalesce((x->>'from')~'^\d{4}-\d{2}-\d{2}$',false) or not coalesce((x->>'to')~'^\d{4}-\d{2}-\d{2}$',false)
   or not coalesce((x->>'retrievedAt')~'^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$',false)
   or exists(select 1 from unnest(array['symbol','source','from','to','retrievedAt','trend']) a where jsonb_typeof(x->a) is distinct from 'string')
   or exists(select 1 from unnest(array['mentions','buzz','sentiment','bullishPct','bearishPct']) a where jsonb_typeof(x->a) is distinct from 'number')
  then raise exception 'INVALID_ADANOS_ROW';end if;
  f:=(x->>'from')::date;e:=(x->>'to')::date;t:=(x->>'retrievedAt')::timestamptz;
  if e<f or e-f>29 or e>=(t at time zone 'UTC')::date or t>now() or t<=now()-interval '72 hours' or (e+1)::timestamp at time zone 'UTC'<=now()-interval '4 days'
   or (x->>'mentions')::numeric not between 0 and 9007199254740991 or trunc((x->>'mentions')::numeric)<>(x->>'mentions')::numeric
   or (x->>'buzz')::numeric not between 0 and 100 or (x->>'sentiment')::numeric not between -1 and 1
   or (x->>'bullishPct')::numeric not between 0 and 100 or (x->>'bearishPct')::numeric not between 0 and 100
   or (x->>'bullishPct')::numeric+(x->>'bearishPct')::numeric>100
  then raise exception 'INVALID_ADANOS_VALUE';end if;
  k:=concat_ws('|',x->>'symbol',x->>'source',x->>'from',x->>'to');
  if k=any(keys) then raise exception 'DUPLICATE_ADANOS_ROW';end if;
  keys:=array_append(keys,k);captured:=greatest(captured,t);
 end loop;
 select owner_id into uid from public.pareto_dashboard_snapshot where singleton;
 if uid is null then raise exception 'OWNER_UNVERIFIED';end if;
 perform pg_advisory_xact_lock(hashtextextended('pareto-adanos-personal-v1',0));
 select * into prev from public.pareto_adanos_personal where singleton for update;
 if found and prev.owner_id=uid then
  if prev.captured_at>captured then raise exception 'OLDER_ADANOS_PACKET';end if;
  if prev.captured_at=captured then
   if prev.payload is distinct from p_packet then raise exception 'CONFLICTING_ADANOS_PACKET';end if;
   return jsonb_build_object('status','UNCHANGED','rows',jsonb_array_length(p_packet->'rows'),'capturedAt',captured);
  end if;
 end if;
 insert into public.pareto_adanos_personal(singleton,owner_id,captured_at,payload) values(true,uid,captured,p_packet)
 on conflict(singleton) do update set owner_id=excluded.owner_id,captured_at=excluded.captured_at,payload=excluded.payload;
 return jsonb_build_object('status','STORED','rows',jsonb_array_length(p_packet->'rows'),'capturedAt',captured);
end $$;
revoke all on function public.pareto_store_adanos_personal(jsonb) from public,anon,authenticated;
grant execute on function public.pareto_store_adanos_personal(jsonb) to service_role;
commit;
