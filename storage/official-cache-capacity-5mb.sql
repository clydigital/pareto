-- Applied to production 2026-12-08; existing lease, grants and payload validation retained.
begin;
alter table pareto_research_private.official_cache drop constraint official_cache_payload_check, add constraint official_cache_payload_check check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=5500000);
create or replace function public.pareto_cache_commit(p_lease uuid,p_revision bigint,p_payload jsonb) returns jsonb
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
commit;
