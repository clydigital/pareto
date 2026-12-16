-- A read-only, live technical contract. No copying into research editions.
-- Source: atomic owner-only Pareto dashboard commit, checked against private cache revision.
create view pareto_research_private.unified_daily_technicals with (security_invoker=true) as
with source as (
 select s.revision,s.committed_at,s.snapshot->>'expectedSession' expected_session,
 s.snapshot#>>'{universeDaily,session}' universe_session,s.snapshot#>>'{bulkMarket,session}' bulk_session,
 c.revision cache_revision,s.snapshot
 from public.pareto_dashboard_snapshot s
 left join pareto_research_private.official_cache c on c.singleton
 where s.singleton
), rows as (
 select s.*,r.value r,count(*) over(partition by r.value->>'symbol') symbol_count
 from source s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.snapshot#>'{universeDaily,rows}')='array' then s.snapshot#>'{universeDaily,rows}' else '[]'::jsonb end) r
), facts as (
 select r.revision,r.cache_revision,r.committed_at,r.expected_session,r.universe_session,r.bulk_session,r.symbol_count,
 r.r->>'symbol' symbol,r.r->>'session' session,r.r->>'historySession' history_session,r.r->>'basis' basis,
 case when jsonb_typeof(r.r->'close')='number' then (r.r->>'close')::numeric end close,
 case when jsonb_typeof(r.r->'technicalClose')='number' then (r.r->>'technicalClose')::numeric end technical_close,
 b.n bulk_count,b.close grouped_close,b.source bulk_source,b.status bulk_status,
 a.d20,a.d50,a.n20,a.n50,a.ready20,a.ready50,
 case when r.r#>>'{dailyStochRsi,asOf}'=r.r->>'session' and r.r#>>'{dailyStochRsi,status}'='INDICATIVE' and jsonb_typeof(r.r#>'{dailyStochRsi,d}')='number'
 then case when (r.r#>>'{dailyStochRsi,d}')::numeric between 0 and 100 then r.r->'dailyStochRsi' end end daily_momentum
 from rows r
 left join lateral (
 select count(*) n,max(case when jsonb_typeof(x->'close')='number' then (x->>'close')::numeric end) close,max(x->>'source') source,max(x->>'status') status
 from jsonb_array_elements(case when jsonb_typeof(r.snapshot#>'{bulkMarket,rows}')='array' then r.snapshot#>'{bulkMarket,rows}' else '[]'::jsonb end) x
 where x->>'symbol'=r.r->>'symbol' and x->>'session'=r.r->>'session'
 ) b on true
 left join lateral (
 select count(*) filter(where x->>'period'='20') n20,count(*) filter(where x->>'period'='50') n50,
 (jsonb_agg(x) filter(where x->>'period'='20'))->0 d20,
 (jsonb_agg(x) filter(where x->>'period'='50'))->0 d50,
 count(*) filter(where x->>'period'='20' and valid) ready20,
 count(*) filter(where x->>'period'='50' and valid) ready50
 from (
 select x,case when jsonb_typeof(x->'ema')='number' and jsonb_typeof(x->'lower')='number' and jsonb_typeof(x->'upper')='number'
 and jsonb_typeof(x->'sampleCount')='number' and x->>'period' in ('20','50')
 then (x->>'lower')::numeric>0 and (x->>'lower')::numeric<=(x->>'ema')::numeric and (x->>'ema')::numeric<=(x->>'upper')::numeric
 and (x->>'sampleCount')::numeric>=5*(x->>'period')::numeric and x->>'warmup'='READY'
 and x->>'anchorDay'=r.r->>'session' else false end valid
 from jsonb_array_elements(case when jsonb_typeof(r.r->'bands')='array' then r.r->'bands' else '[]'::jsonb end) x
 where x->>'frame'='D' and x->>'period' in ('20','50')
 ) q
 ) a on true
), classified as (
 select *,case
 when symbol_count<>1 or symbol is null or symbol !~ '^[A-Z][A-Z0-9.-]{0,15}$' then 'IDENTITY_CONFLICT'
 when revision is distinct from cache_revision then 'REVISION_MISMATCH'
 when expected_session is null or session is distinct from expected_session or universe_session is distinct from expected_session or bulk_session is distinct from expected_session then 'SESSION_MISMATCH'
 when bulk_count<>1 or bulk_status is distinct from 'COMPLETED_CLOSE' or bulk_source is distinct from 'Massive grouped daily · unadjusted price' or close is null or close<=0 or grouped_close is distinct from close then 'GROUPED_CLOSE_UNVERIFIED'
 when technical_close is null or technical_close<=0 then 'TECHNICAL_CLOSE_UNAVAILABLE'
 when abs(close-technical_close)>0.0001 then 'CLOSE_BASIS_MISMATCH'
 when basis='PROVISIONAL_CLOSE_BRIDGE' then 'PROVISIONAL_ONLY'
 when basis is distinct from 'NATIVE_HISTORY' or history_session is distinct from session then 'NATIVE_HISTORY_UNVERIFIED'
 when n20<>1 or n50<>1 or ready20<>1 or ready50<>1 then 'WARMUP_OR_BAND_GAP'
 else 'NATIVE_READY' end qualification
 from facts
)
select 'pareto-unified-daily/1'::text contract_version,revision,committed_at,expected_session,session,history_session,
 symbol,basis,qualification,close,technical_close,grouped_close,
 case when n20=1 then d20 end d20,case when n50=1 then d50 end d50,daily_momentum,
 qualification='NATIVE_READY' as qualified_for_shared_review
from classified;
revoke all on pareto_research_private.unified_daily_technicals from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.unified_daily_technicals to service_role;

-- PowerStack inherits the live record via exact US listing identity. Research editions stay immutable.
create view pareto_research_private.powerstack_live_technical_contract with (security_invoker=true) as
with latest as (
 select e.edition_as_of,e.payload from public.power_stack_intelligence_editions e
 join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=e.owner_user_id
 order by e.edition_as_of desc limit 1
), members as (
 select edition_as_of,x->>'id' instrument,x->>'ticker' ticker,count(*) over(partition by x->>'id') identity_count
 from latest cross join lateral jsonb_array_elements(case when jsonb_typeof(payload->'universe')='array' then payload->'universe' else '[]'::jsonb end) x
 where x->>'region'='US' and x->>'id'='US:'||(x->>'ticker')
)
select m.instrument,m.edition_as_of,t.contract_version,t.revision,t.committed_at,t.expected_session,t.session,t.history_session,t.basis,
 case when m.identity_count<>1 then 'IDENTITY_CONFLICT' else coalesce(t.qualification,'NO_SHARED_COVERAGE') end qualification,
 t.close,t.technical_close,t.d20,t.d50,t.daily_momentum,
 coalesce(m.identity_count=1 and t.qualified_for_shared_review,false) qualified_for_shared_review
from members m left join pareto_research_private.unified_daily_technicals t on m.ticker=t.symbol and t.qualification<>'IDENTITY_CONFLICT';
revoke all on pareto_research_private.powerstack_live_technical_contract from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select on pareto_research_private.powerstack_live_technical_contract to service_role;
