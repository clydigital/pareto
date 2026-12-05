-- Owner-only on-demand quote accounting; reserve before an external call.
-- Shares the existing market lease row lock and 24-request Twelve Data budget.
begin;
create table pareto_research_private.quote_attempts (
 provider text not null check(provider in ('TWELVE','ISAHAM')),
 symbol text not null check(length(symbol) between 1 and 24),
 attempted_at timestamptz not null default now()
);
alter table pareto_research_private.quote_attempts enable row level security;
revoke all on pareto_research_private.quote_attempts from public,anon,authenticated,service_role;
grant select,insert,delete on pareto_research_private.quote_attempts to service_role;
create index quote_attempts_time on pareto_research_private.quote_attempts(attempted_at);
create function public.pareto_quote_reserve(p_provider text,p_symbol text) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; used_count integer; reserved integer; cap integer;
begin
 if p_provider not in ('TWELVE','ISAHAM') or p_symbol is null or (p_provider='TWELVE' and p_symbol !~ '^[A-Z][A-Z0-9.-]{0,15}$') or (p_provider='ISAHAM' and p_symbol !~ '^[0-9]{4}$') then return jsonb_build_object('status','INVALID');end if;
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found then return jsonb_build_object('status','UNAVAILABLE');end if;
 delete from pareto_research_private.quote_attempts where attempted_at<=now()-interval '24 hours';
 if exists(select 1 from pareto_research_private.quote_attempts where provider=p_provider and symbol=p_symbol and attempted_at>now()-interval '5 minutes') then return jsonb_build_object('status','COOLDOWN');end if;
 select count(*) into used_count from pareto_research_private.quote_attempts where provider=p_provider;
 select count(*)*6 into reserved from unnest(c.market_attempts) a where a>now()-interval '24 hours';
 cap:=case when p_provider='TWELVE' then least(6,greatest(0,24-reserved)) else 4 end;
 if used_count>=cap then return jsonb_build_object('status','QUOTA_LIMIT');end if;
 insert into pareto_research_private.quote_attempts(provider,symbol) values(p_provider,p_symbol);
 return jsonb_build_object('status','RESERVED','remaining',cap-used_count-1);
end
$$;
revoke all on function public.pareto_quote_reserve(text,text) from public,anon,authenticated;
grant execute on function public.pareto_quote_reserve(text,text) to service_role;
create or replace function public.pareto_cache_acquire_lanes(p_market boolean) returns jsonb
language plpgsql security invoker set search_path='' as $$
declare c pareto_research_private.official_cache%rowtype; official_due boolean; market_due boolean; reserved timestamptz[]; result jsonb; manual_count integer;
begin
 select * into c from pareto_research_private.official_cache where singleton for update;
 if not found or (c.lease_until is not null and c.lease_until>=now()) then return jsonb_build_object('status','DEFERRED','reason','LEASE');end if;
 select coalesce(array_agg(a order by a),'{}'::timestamptz[]) into reserved from unnest(c.market_attempts) a where a>now()-interval '24 hours';
 delete from pareto_research_private.quote_attempts where attempted_at<=now()-interval '24 hours';
 select count(*) into manual_count from pareto_research_private.quote_attempts where provider='TWELVE';
 official_due:=c.last_attempt_at is null or c.last_attempt_at<=now()-interval '6 hours';
 market_due:=coalesce(p_market,false) and cardinality(reserved)<4 and 6*(cardinality(reserved)+1)+manual_count<=24 and not exists(select 1 from unnest(reserved) a where a>now()-interval '30 minutes');
 if not official_due and not market_due then return jsonb_build_object('status','DEFERRED','reason','NOT_DUE_OR_BUDGET');end if;
 update pareto_research_private.official_cache set lease=gen_random_uuid(),lease_until=now()+interval '15 minutes',
 last_attempt_at=case when official_due then now() else c.last_attempt_at end,
 market_attempts=case when market_due then array_append(reserved,now()) else reserved end
 where singleton returning jsonb_build_object('lease',lease,'revision',revision,'payload',payload,'officialDue',official_due,'marketDue',market_due) into result;
 return result;
end
$$;
commit;
