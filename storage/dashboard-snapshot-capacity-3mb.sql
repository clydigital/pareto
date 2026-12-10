-- Expand bounded owner-only snapshot; preserve atomic lease commit and authorization.
begin;
alter table public.pareto_dashboard_snapshot drop constraint pareto_dashboard_snapshot_snapshot_check, add constraint pareto_dashboard_snapshot_snapshot_check check(snapshot is null or (jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=3000000));
create or replace function public.pareto_cache_commit_dashboard(p_lease uuid,p_revision bigint,p_payload jsonb,p_snapshot jsonb) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='30s' as $$
declare result jsonb;
begin
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or p_snapshot->>'version' is distinct from '1'
 or coalesce(p_snapshot->>'hostedScope','') not in ('OFFICIAL_ONLY','MARKET_AND_OFFICIAL')
 or jsonb_typeof(p_snapshot->'generatedAt') is distinct from 'string'
 or p_snapshot#>'{portfolio,items}' is distinct from '[]'::jsonb
 or (p_snapshot->'brain' is not null and p_snapshot->'brain'<>'null'::jsonb) then raise exception 'Invalid official-only snapshot';end if;
 if octet_length(p_snapshot::text)>3000000 then raise exception 'Dashboard snapshot capacity exceeded';end if;
 result=public.pareto_cache_commit(p_lease,p_revision,p_payload);
 update public.pareto_dashboard_snapshot set revision=p_revision+1,snapshot=p_snapshot,committed_at=now() where singleton;
 if not found then raise exception 'Dashboard missing';end if;
 return result;
end
$$;
revoke all on function public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
