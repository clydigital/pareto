-- Owner-admin staged connector acquisition; worker reads only through a fenced RPC.
begin;
create table pareto_research_private.market_seed (
 singleton boolean primary key default true check(singleton),
 seed jsonb not null check(jsonb_typeof(seed)='object' and octet_length(seed::text)<=600000)
);
alter table pareto_research_private.market_seed enable row level security;
revoke all on pareto_research_private.market_seed from public,anon,authenticated,service_role;
grant select on pareto_research_private.market_seed to service_role;
create function public.pareto_cache_acquire_seed() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; s jsonb; result jsonb;
begin
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found then return jsonb_build_object('status','DEFERRED');end if;
 select seed into s from pareto_research_private.market_seed where singleton;
 if s is null or s->>'id' is null or c.payload->>'connectorSeedId'=s->>'id' then return jsonb_build_object('status','NO_PENDING_SEED');end if;
 if c.lease_until>=now() or octet_length(c.payload::text)+octet_length(s::text)>2150000 then return jsonb_build_object('status','DEFERRED');end if;
 update pareto_research_private.official_cache set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes'
 where singleton returning jsonb_build_object('lease',lease,'revision',revision,'payload',payload,'seed',s) into result;
 return result;
end
$$;
revoke all on function public.pareto_cache_acquire_seed() from public,anon,authenticated;
grant execute on function public.pareto_cache_acquire_seed() to service_role;
commit;
