-- Independent due times, shared atomic snapshot fence, conservative per-lane reservations.
begin;
alter table pareto_research_private.official_cache add column market_attempts timestamptz[] not null default '{}'::timestamptz[] check(cardinality(market_attempts)<=4);
grant update(market_attempts) on pareto_research_private.official_cache to service_role;
create function public.pareto_cache_acquire_lanes(p_market boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; official_due boolean; market_due boolean; reserved timestamptz[]; result jsonb;
begin
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found or (c.lease_until is not null and c.lease_until>=now()) then return jsonb_build_object('status','DEFERRED','reason','LEASE');end if;
 select coalesce(array_agg(a order by a),'{}'::timestamptz[]) into reserved from unnest(c.market_attempts) a where a>now()-interval '24 hours';
 official_due:=c.last_attempt_at is null or c.last_attempt_at<=now()-interval '6 hours';
 market_due:=coalesce(p_market,false) and cardinality(reserved)<4 and not exists(select 1 from unnest(reserved) a where a>now()-interval '30 minutes');
 if not official_due and not market_due then return jsonb_build_object('status','DEFERRED','reason','NOT_DUE_OR_BUDGET');end if;
 update pareto_research_private.official_cache set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',
 last_attempt_at=case when official_due then now() else c.last_attempt_at end,
 market_attempts=case when market_due then array_append(reserved,now()) else reserved end
 where singleton returning jsonb_build_object('lease',lease,'revision',revision,'payload',payload,'officialDue',official_due,'marketDue',market_due) into result;
 return result;
end
$$;
revoke all on function public.pareto_cache_acquire_lanes(boolean) from public,anon,authenticated;
grant execute on function public.pareto_cache_acquire_lanes(boolean) to service_role;
commit;
