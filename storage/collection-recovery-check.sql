-- Additive service-only receipt contract for existing deployments.
-- No raw cache data, grants to browser roles, provider budgets or leases changed.
begin;
create or replace function public.pareto_cache_check() returns jsonb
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
revoke all on function public.pareto_cache_check() from public,anon,authenticated;
grant execute on function public.pareto_cache_check() to service_role;
commit;
