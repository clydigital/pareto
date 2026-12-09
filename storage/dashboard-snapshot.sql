-- Owner-only read model; default-deny until the owner is explicitly bound.
begin;
create table public.pareto_dashboard_snapshot (
 singleton boolean primary key default true check(singleton),
 owner_id uuid references auth.users(id) on delete set null,
 revision bigint not null default 0 check(revision>=0),
 snapshot jsonb check(snapshot is null or (jsonb_typeof(snapshot)='object' and octet_length(snapshot::text)<=2000000)),
 committed_at timestamptz
);
insert into public.pareto_dashboard_snapshot(singleton) values(true);
alter table public.pareto_dashboard_snapshot enable row level security;
revoke all on public.pareto_dashboard_snapshot from public,anon,authenticated,service_role;
grant select on public.pareto_dashboard_snapshot to authenticated,service_role;
grant update(revision,snapshot,committed_at) on public.pareto_dashboard_snapshot to service_role;
create policy pareto_owner_read on public.pareto_dashboard_snapshot for select to authenticated
 using (owner_id is not null and owner_id=(select auth.uid()));
create function public.pareto_cache_commit_dashboard(p_lease uuid,p_revision bigint,p_payload jsonb,p_snapshot jsonb) returns jsonb
language plpgsql security invoker set search_path='' set statement_timeout='30s' as $$
declare result jsonb;
begin
 if p_snapshot is null or jsonb_typeof(p_snapshot)<>'object' or p_snapshot->>'version' is distinct from '1'
 or p_snapshot->>'hostedScope' is distinct from 'OFFICIAL_ONLY'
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
revoke all on function public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.pareto_cache_commit_dashboard(uuid,bigint,jsonb,jsonb) to service_role;
commit;
