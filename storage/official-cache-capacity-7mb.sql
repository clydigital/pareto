-- 7 MB working cache and combined seed admission; preserve 0.7 MB database JSONB overhead allowance.
begin;
alter table pareto_research_private.official_cache drop constraint official_cache_payload_check, add constraint official_cache_payload_check check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=7700000);
create or replace function public.pareto_cache_commit(p_lease uuid,p_revision bigint,p_payload jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result bigint;
begin
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or p_payload->>'version' is distinct from '1'
 or jsonb_typeof(p_payload->'entries') is distinct from 'object'
 or octet_length(p_payload::text)>7700000 or p_revision is null or p_revision<0 then
 raise exception 'Invalid cache';
 end if;
 update pareto_research_private.official_cache set payload=p_payload,revision=revision+1,committed_at=now(),lease=null,lease_until=null
 where singleton and lease=p_lease and revision=p_revision and lease_until>now() returning revision into result;
 if result is null then raise exception 'Lease rejected'; end if;
 if not exists(select 1 from pareto_research_private.official_cache where singleton and revision=result and payload=p_payload) then raise exception 'Readback failed'; end if;
 return jsonb_build_object('status','COMMITTED','revision',result);
end
$$;
create or replace function public.pareto_cache_acquire_seed() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; s jsonb; result jsonb;
begin
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found then return jsonb_build_object('status','DEFERRED');end if;
 select seed into s from pareto_research_private.market_seed where singleton;
 if s is null or s->>'id' is null or c.payload->>'connectorSeedId'=s->>'id' then return jsonb_build_object('status','NO_PENDING_SEED');end if;
 if c.lease_until>=now() or octet_length(c.payload::text)+octet_length(s::text)>7000000 then return jsonb_build_object('status','DEFERRED');end if;
 update pareto_research_private.official_cache set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes'
 where singleton returning jsonb_build_object('lease',lease,'revision',revision,'payload',payload,'seed',s) into result;
 return result;
end
$$;
notify pgrst, 'reload schema';
commit;
