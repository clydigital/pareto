-- Live 2026-12-22. Verified official cache projection (existing official lease, no additional source requests).
-- Projects validated US Treasury series into treasury_daily_closes and JP/DE into private rw_foreign_yields.
-- Preserves previously observed dates, inserts new sessions only and never overwrites historical data.
-- Fails open on projection errors to avoid blocking the upstream official cache lease/commit.
-- Source cache is private and trigger function remains non-executable by anon/authenticated users.
CREATE OR REPLACE FUNCTION pareto_research_private.sync_official_yield_cache()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 begin
  with a as (
   select x.tenor,(j.value->>'date')::date d,(j.value->>'value')::numeric v
   from (values ('us2y'::text,'US02Y'::text),('us10y-fred','US10Y')) x(tenor,code)
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(NEW.payload #> array['sovereignYieldHistory','rows',x.code],'[]'::jsonb)) j
  ), b as (
   select x.tenor,(j.value->>'date')::date d,(j.value->>x.code)::numeric v
   from (values ('us2y'::text,'year2'::text),('us5y-fred','year5'),('us10y-fred','year10'),('us30y-fred','year30')) x(tenor,code)
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(NEW.payload #> '{entries,treasury,value,payload}','[]'::jsonb)) j
   where NEW.payload #>> '{entries,treasury,value,provider}'='US Treasury' and j.value ? x.code
  ), cand as (select * from a union all select * from b)
  insert into public.treasury_daily_closes(id,tenor_id,observation_date,yield_percent,source_url)
  select 'treasury-nominal:'||x.tenor||':'||x.d::text||':'||pg_catalog.to_char(x.v,'FM999999990.0000'),
   x.tenor,x.d,x.v,
   'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value='||
    pg_catalog.to_char(x.d,'YYYY')
  from cand x
  where x.d between date '2022-01-01' and current_date and x.v between 0 and 30
   and not exists(select 1 from public.treasury_daily_closes t where t.tenor_id=x.tenor and t.observation_date=x.d)
  on conflict(id) do nothing;
 exception when others then
  raise warning 'US cache projection failed (%).',sqlstate;
 end;
 begin
  with cand as (
   select x.country,x.tenor,(j.value->>'date')::date d,(j.value->>'value')::numeric v
   from (values ('JP'::text,2,'JP02Y'::text),('JP',10,'JP10Y'),
                ('DE',2,'DE02Y'),('DE',10,'DE10Y')) x(country,tenor,code)
   cross join lateral pg_catalog.jsonb_array_elements(coalesce(NEW.payload #> array['sovereignYieldHistory','rows',x.code],'[]'::jsonb)) j
  )
  insert into pareto_research_private.rw_foreign_yields(country,day,tenor,yield_percent,source_url)
  select x.country,x.d,x.tenor,x.v,
   case when x.country='JP' then
      case when x.d>=(pg_catalog.date_trunc('month',current_date::timestamp)-interval '1 month')::date
        then 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/jgbcme.csv'
        else 'https://www.mof.go.jp/english/policy/jgbs/reference/interest_rate/historical/jgbcme_all.csv' end
    else 'https://api.statistiken.bundesbank.de/rest/data/BBSSY/'||
      case when x.tenor=2 then 'D.REN.EUR.A610.000000WT0202.A'
           else 'D.REN.EUR.A630.000000WT1010.A' end end
  from cand x where x.d between date '2022-01-01' and current_date and x.v between -5 and 30
  on conflict(country,day,tenor) do nothing;
 exception when others then
  raise warning 'Foreign cache projection failed (%).',sqlstate;
 end;
 return NEW;
end $function$
;
REVOKE ALL ON FUNCTION pareto_research_private.sync_official_yield_cache() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS official_yield_cache_projection ON pareto_research_private.official_cache;
CREATE TRIGGER official_yield_cache_projection AFTER UPDATE OF payload ON pareto_research_private.official_cache FOR EACH ROW WHEN ((new.payload IS DISTINCT FROM old.payload)) EXECUTE FUNCTION pareto_research_private.sync_official_yield_cache();
