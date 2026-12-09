begin;
create or replace function public.pareto_cache_commit_dashboard(p_lease uuid,p_revision bigint,p_payload jsonb,p_snapshot jsonb) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='30s' as $$
declare result jsonb;
begin
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or p_snapshot->>'version' is distinct from '1'
 or coalesce(p_snapshot->>'hostedScope','') not in ('OFFICIAL_ONLY','MARKET_AND_OFFICIAL')
 or jsonb_typeof(p_snapshot->'generatedAt') is distinct from 'string'
 or p_snapshot#>'{portfolio,items}' is distinct from '[]'::jsonb
 or (p_snapshot->'brain' is not null and p_snapshot->'brain'<>'null'::jsonb)
 or octet_length(p_snapshot::text)>2000000 then raise exception 'Invalid official-only snapshot';end if;
 result=public.pareto_cache_commit(p_lease,p_revision,p_payload);
 update public.pareto_dashboard_snapshot set revision=p_revision+1,snapshot=p_snapshot,committed_at=now() where singleton;
 if not found then raise exception 'Dashboard missing';end if;
 return result;
end
$$;
commit;
