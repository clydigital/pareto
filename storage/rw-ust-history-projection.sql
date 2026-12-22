-- Live 2026-12-22. Nonblocking bridge from private completed Treasury closes to public history.
-- All five official tenors, including US20Y, are retained without duplicate dates or value overwrites.
-- This adds no provider call and runs only on source table insert / yield update.
CREATE OR REPLACE FUNCTION pareto_research_private.sync_rw_ust_into_public_treasury()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 begin
  insert into public.treasury_daily_closes
    (id,tenor_id,observation_date,yield_percent,source_url)
  select 'treasury-nominal:'||s.tenor||':'||NEW.day::text||':'||pg_catalog.to_char(s.y,'FM999999990.0000'),
    s.tenor,NEW.day,s.y,
    'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value='||pg_catalog.to_char(NEW.day,'YYYY')
  from (values ('us2y'::text,NEW.y2),
               ('us5y-fred',NEW.y5),
               ('us10y-fred',NEW.y10),
               ('us20y-fred',NEW.y20),
               ('us30y-fred',NEW.y30)) s(tenor,y)
  where NEW.day between date '2022-01-01' and current_date and s.y between 0 and 30
    and not exists (select 1 from public.treasury_daily_closes t where t.tenor_id=s.tenor and t.observation_date=NEW.day)
  on conflict(id) do nothing;
 exception when others then
  raise warning 'Treasury 5-tenor history projection failed (%).',SQLSTATE;
 end;
 return NEW;
end $function$
;
REVOKE ALL ON FUNCTION pareto_research_private.sync_rw_ust_into_public_treasury() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS rw_ust_public_history_projection ON pareto_research_private.rw_ust;
CREATE TRIGGER rw_ust_public_history_projection AFTER INSERT OR UPDATE OF y2, y5, y10, y20, y30 ON pareto_research_private.rw_ust FOR EACH ROW EXECUTE FUNCTION pareto_research_private.sync_rw_ust_into_public_treasury();
