-- Isolated EODHD personal-only storage. No projection or shared research trigger.
begin;
create table public.pareto_bursa_personal (
 instrument_id text primary key check(instrument_id in ('MY:5347','MY:6742','MY:5141')),
 owner_id uuid not null references auth.users(id) on delete cascade,
 source_day date not null,
 retrieved_at timestamptz not null,
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=160000)
);
alter table public.pareto_bursa_personal enable row level security;
revoke all on public.pareto_bursa_personal from public,anon,authenticated,service_role;
grant select(payload) on public.pareto_bursa_personal to authenticated;
grant select,insert,update on public.pareto_bursa_personal to service_role;
create policy pareto_bursa_owner_read on public.pareto_bursa_personal for select to authenticated
 using(owner_id=(select auth.uid()) and exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=(select auth.uid())));
create table pareto_research_private.bursa_personal_run (
 singleton boolean primary key default true check(singleton),
 attempt_day date not null,
 lease uuid not null,
 lease_until timestamptz not null,
 state text not null check(state in ('RESERVED','STORED','PARTIAL','NO_DATA')),
 rows_written integer not null default 0 check(rows_written between 0 and 3)
);
alter table pareto_research_private.bursa_personal_run enable row level security;
revoke all on pareto_research_private.bursa_personal_run from public,anon,authenticated,service_role;
grant select,insert,update on pareto_research_private.bursa_personal_run to service_role;
create function public.pareto_cache_bursa_reserve() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date; r pareto_research_private.bursa_personal_run%rowtype;
begin
 if not exists(select 1 from public.pareto_dashboard_snapshot where singleton and owner_id is not null) then return jsonb_build_object('status','OWNER_UNVERIFIED');end if;
 perform pg_advisory_xact_lock(hashtextextended('pareto-bursa-personal-v1',0));
 select * into r from pareto_research_private.bursa_personal_run where singleton for update;
 if found and r.attempt_day>=d then return jsonb_build_object('status','ALREADY_ATTEMPTED');end if;
 insert into pareto_research_private.bursa_personal_run(singleton,attempt_day,lease,lease_until,state,rows_written)
 values(true,d,gen_random_uuid(),now()+interval '5 minutes','RESERVED',0)
 on conflict(singleton) do update set attempt_day=excluded.attempt_day,lease=excluded.lease,lease_until=excluded.lease_until,state='RESERVED',rows_written=0
 returning * into r;
 return jsonb_build_object('status','RESERVED','lease',r.lease);
end $$;
create function public.pareto_cache_bursa_commit(p_lease uuid,p_rows jsonb) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='12s' as $$
declare uid uuid;r pareto_research_private.bursa_personal_run%rowtype;x jsonb;b jsonb;f jsonb;z jsonb;id text;d date;t timestamptz;prev date;last_bar jsonb;keys text[]:='{}';frames text[];periods int[];n int;cnt int:=0;
begin
 select * into r from pareto_research_private.bursa_personal_run where singleton for update;
 if not found or r.lease is distinct from p_lease or r.state<>'RESERVED' or r.lease_until<=now() then raise exception 'BURSA_LEASE_REJECTED';end if;
 select owner_id into uid from public.pareto_dashboard_snapshot where singleton;
 if uid is null then raise exception 'OWNER_UNVERIFIED';end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or octet_length(p_rows::text)>480000 then raise exception 'INVALID_BURSA_PACKET';end if;
 if jsonb_array_length(p_rows)>3 then raise exception 'INVALID_BURSA_COUNT';end if;
 for x in select value from jsonb_array_elements(p_rows) loop
  if jsonb_typeof(x) is distinct from 'object' or x->>'version' is distinct from '1' or x->>'scope' is distinct from 'PERSONAL_ONLY' or x->>'source' is distinct from 'EODHD' or x->>'currency' is distinct from 'MYR'
   or x->>'adjustment' is distinct from 'PROVIDER_ADJUSTED_CLOSE' or x->>'calendar' is distinct from 'UNVERIFIED'
   or exists(select 1 from jsonb_object_keys(x) k where k not in ('version','scope','source','symbol','instrumentId','currency','retrievedAt','asOf','rawClose','adjustedClose','adjustment','calendar','ageDays','bars','frames'))
   or jsonb_typeof(x->'bars') is distinct from 'array' or jsonb_typeof(x->'frames') is distinct from 'array'
  then raise exception 'INVALID_BURSA_ROW';end if;
  id:=x->>'instrumentId';
  if id is null or id not in ('MY:5347','MY:6742','MY:5141') or x->>'symbol' is distinct from substring(id from 4)||'.KLSE' or id=any(keys) then raise exception 'BURSA_IDENTITY';end if;
  keys:=array_append(keys,id);
  if not coalesce(pg_input_is_valid(x->>'asOf','date'),false) or not coalesce(pg_input_is_valid(x->>'retrievedAt','timestamp with time zone'),false) then raise exception 'BURSA_CLOCK';end if;
  d:=(x->>'asOf')::date;t:=(x->>'retrievedAt')::timestamptz;
  if t>now() or t<now()-interval '10 minutes' or d>=(t at time zone 'Asia/Kuala_Lumpur')::date or d<(t at time zone 'Asia/Kuala_Lumpur')::date-365 then raise exception 'BURSA_CLOCK';end if;
  n:=jsonb_array_length(x->'bars');
  if n not between 1 and 370 or jsonb_array_length(x->'frames')<>2 then raise exception 'BURSA_DEPTH';end if;
  prev:=null;last_bar:=null;
  for b in select value from jsonb_array_elements(x->'bars') loop
   if jsonb_typeof(b) is distinct from 'object' or exists(select 1 from jsonb_object_keys(b) k where k not in ('date','open','high','low','close','adjusted_close','volume'))
    or not coalesce(pg_input_is_valid(b->>'date','date'),false)
    or exists(select 1 from unnest(array['open','high','low','close','adjusted_close','volume']) k where jsonb_typeof(b->k) is distinct from 'number')
   then raise exception 'BURSA_BAR';end if;
   if (b->>'date')::date>d or (b->>'date')::date<(t at time zone 'Asia/Kuala_Lumpur')::date-365 or extract(isodow from (b->>'date')::date)>5
    or (prev is not null and ((b->>'date')::date<=prev or (b->>'date')::date-prev>7))
    or least((b->>'open')::numeric,(b->>'high')::numeric,(b->>'low')::numeric,(b->>'close')::numeric,(b->>'adjusted_close')::numeric)<=0
    or (b->>'volume')::numeric<0 or (b->>'low')::numeric>least((b->>'open')::numeric,(b->>'close')::numeric)
    or (b->>'high')::numeric<greatest((b->>'open')::numeric,(b->>'close')::numeric)
   then raise exception 'BURSA_BAR';end if;
   prev:=(b->>'date')::date;last_bar:=b;
  end loop;
  if prev is distinct from d or x->'rawClose' is distinct from last_bar->'close' or x->'adjustedClose' is distinct from last_bar->'adjusted_close' then raise exception 'BURSA_ANCHOR';end if;
  frames:='{}';
  for f in select value from jsonb_array_elements(x->'frames') loop
   if jsonb_typeof(f) is distinct from 'object' or f->>'frame' is null or f->>'frame' not in ('D','W') or f->>'frame'=any(frames)
    or f->>'qualification' is distinct from 'CALENDAR_UNVERIFIED' or jsonb_typeof(f->'bands') is distinct from 'array'
    or jsonb_typeof(f->'sampleCount') is distinct from 'number'
   then raise exception 'BURSA_FRAME';end if;
   frames:=array_append(frames,f->>'frame');
   if jsonb_array_length(f->'bands')<>4 or (f->>'sampleCount')::numeric not between 0 and n then raise exception 'BURSA_FRAME';end if;
   if f->>'frame'='D' and ((f->>'sampleCount')::int<>n or f->>'asOf' is distinct from x->>'asOf' or f->'adjustedClose' is distinct from x->'adjustedClose') then raise exception 'BURSA_FRAME';end if;
   if jsonb_typeof(f->'stochRsiD') not in ('number','null') or (jsonb_typeof(f->'stochRsiD')='number' and (f->>'stochRsiD')::numeric not between 0 and 100) then raise exception 'BURSA_MOMENTUM';end if;
   periods:='{}';
   for z in select value from jsonb_array_elements(f->'bands') loop
    if jsonb_typeof(z) is distinct from 'object' or coalesce(z->>'period','') not in ('20','50','100','200') or (z->>'period')::int=any(periods)
      or z->>'warmup' is distinct from (case when (f->>'sampleCount')::int>=5*(z->>'period')::int then 'READY' when (f->>'sampleCount')::int>=(z->>'period')::int then 'SHORT_WARMUP' else 'INSUFFICIENT' end)
    then raise exception 'BURSA_BAND';end if;
    periods:=array_append(periods,(z->>'period')::int);
   end loop;
  end loop;
  insert into public.pareto_bursa_personal(instrument_id,owner_id,source_day,retrieved_at,payload)
  values(id,uid,d,t,x)
  on conflict(instrument_id) do update set owner_id=excluded.owner_id,source_day=excluded.source_day,retrieved_at=excluded.retrieved_at,payload=excluded.payload
   where public.pareto_bursa_personal.owner_id=excluded.owner_id and public.pareto_bursa_personal.source_day<=excluded.source_day and public.pareto_bursa_personal.retrieved_at<excluded.retrieved_at;
  if found then cnt:=cnt+1;end if;
 end loop;
 update pareto_research_private.bursa_personal_run set state=case when cnt=3 then 'STORED' when cnt>0 then 'PARTIAL' else 'NO_DATA' end,rows_written=cnt where singleton;
 return jsonb_build_object('status',case when cnt=3 then 'STORED' when cnt>0 then 'PARTIAL' else 'NO_DATA' end,'rows',cnt);
end $$;
create function public.pareto_cache_bursa_check() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('status',coalesce((select state from pareto_research_private.bursa_personal_run where singleton),'NOT_RUN'),'rows',coalesce((select rows_written from pareto_research_private.bursa_personal_run where singleton),0),'stored',(select count(*) from public.pareto_bursa_personal p where exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=p.owner_id)))
$$;
revoke all on function public.pareto_cache_bursa_reserve(),public.pareto_cache_bursa_commit(uuid,jsonb),public.pareto_cache_bursa_check() from public,anon,authenticated;
grant execute on function public.pareto_cache_bursa_reserve(),public.pareto_cache_bursa_commit(uuid,jsonb),public.pareto_cache_bursa_check() to service_role;
commit;
