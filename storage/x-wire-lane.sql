-- Independent X acquisition, shared revision/lease fence. No new public data or credentials.
begin;
alter table pareto_research_private.official_cache add column if not exists x_attempt_at timestamptz;
grant update(x_attempt_at) on pareto_research_private.official_cache to service_role;
create or replace function public.pareto_cache_acquire_x() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; result jsonb;
begin
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found or (c.lease_until is not null and c.lease_until>=now()) then return jsonb_build_object('status','DEFERRED','reason','LEASE');end if;
 if c.x_attempt_at is not null and c.x_attempt_at>now()-interval '75 minutes' then return jsonb_build_object('status','DEFERRED','reason','COOLDOWN');end if;
 update pareto_research_private.official_cache set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',x_attempt_at=now()
 where singleton returning jsonb_build_object('lease',lease,'revision',revision,'xHosted',coalesce(payload->'xHosted','{"posts":[],"attempts":[]}'::jsonb)) into result;
 return result;
end
$$;
revoke all on function public.pareto_cache_acquire_x() from public,anon,authenticated;
grant execute on function public.pareto_cache_acquire_x() to service_role;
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
 if jsonb_array_length(p_x_hosted->'posts')>150 or jsonb_array_length(p_x_hosted->'attempts')>15 then raise exception 'X cache limit';end if;
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found or c.lease is distinct from p_lease or c.revision is distinct from p_revision or c.lease_until is null or c.lease_until<=now() then raise exception 'X lease rejected';end if;
 select snapshot into s from public.pareto_dashboard_snapshot where singleton and revision=p_revision;
 if s is null then raise exception 'Dashboard revision mismatch';end if;
 return public.pareto_cache_commit_dashboard(p_lease,p_revision,jsonb_set(c.payload,'{xHosted}',p_x_hosted,true),jsonb_set(s,'{xWire}',p_x_wire,true));
end
$$;
revoke all on function public.pareto_cache_commit_x(uuid,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pareto_cache_commit_x(uuid,bigint,jsonb,jsonb) to service_role;
commit;
