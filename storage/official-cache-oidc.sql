-- Service-only narrow RPCs. No direct login or Data API exposure of the private schema.
begin;
grant usage on schema pareto_research_private to service_role;
grant select on pareto_research_private.official_cache to service_role;
grant update(revision,payload,last_attempt_at,committed_at,lease,lease_until) on pareto_research_private.official_cache to service_role;
create function public.pareto_cache_check() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('status','CONNECTED','revision',revision,'committedAt',committed_at,
 'recovery',jsonb_build_object(
  'version',1,
  'marketAcquiredAt',case when payload->'marketReceipt'->>'status'='ACQUIRED' then payload->'marketReceipt'->>'asOf' end,
  'bulkAcquiredAt',case when payload->'bulkReceipt'->>'status'='ACQUIRED' then payload->'bulkReceipt'->>'asOf' end,
  'lastAcquiredMarketAt',payload->'scheduledCollection'->>'lastAcquiredMarketAt',
  'lastRecoveryTarget',payload->'scheduledCollection'->>'lastRecoveryTarget',
  'technicalRefresh',payload->'technicalRefresh'
 ))
 from pareto_research_private.official_cache where singleton
$$;
create function public.pareto_cache_acquire() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result jsonb;
begin
 update pareto_research_private.official_cache
 set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',last_attempt_at=now()
 where singleton and (lease_until is null or lease_until<now())
 and (last_attempt_at is null or last_attempt_at<=now()-interval '6 hours')
 returning jsonb_build_object('lease',lease,'revision',revision,'payload',payload) into result;
 return coalesce(result,jsonb_build_object('status','DEFERRED'));
end
$$;
create function public.pareto_cache_commit(p_lease uuid,p_revision bigint,p_payload jsonb) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare result bigint;
begin
 if p_payload is null or jsonb_typeof(p_payload)<>'object' or p_payload->>'version' is distinct from '1'
 or jsonb_typeof(p_payload->'entries') is distinct from 'object'
 or octet_length(p_payload::text)>5500000 or p_revision is null or p_revision<0 then
 raise exception 'Invalid cache';
 end if;
 update pareto_research_private.official_cache set payload=p_payload,revision=revision+1,committed_at=now(),lease=null,lease_until=null
 where singleton and lease=p_lease and revision=p_revision and lease_until>now() returning revision into result;
 if result is null then raise exception 'Lease rejected'; end if;
 if not exists(select 1 from pareto_research_private.official_cache where singleton and revision=result and payload=p_payload) then raise exception 'Readback failed'; end if;
 return jsonb_build_object('status','COMMITTED','revision',result);
end
$$;
revoke all on function public.pareto_cache_check() from public,anon,authenticated;
revoke all on function public.pareto_cache_acquire() from public,anon,authenticated;
revoke all on function public.pareto_cache_commit(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.pareto_cache_check(),public.pareto_cache_acquire(),public.pareto_cache_commit(uuid,bigint,jsonb) to service_role;
commit;
