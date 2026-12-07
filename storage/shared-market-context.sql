-- Read-only, bounded extension of the existing service-only OIDC research context.
-- No new public data access, no new provider calls, no canonical write.
begin;
create or replace function public.pareto_cache_research_context() returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('versions',coalesce((select versions from public.pareto_thesis_memory where singleton),'[]'::jsonb),
 'creators',coalesce((select records from public.pareto_creator_feed where singleton),'[]'::jsonb),
 'earnings',coalesce((select jsonb_agg(to_jsonb(e)) from (
  select r.ticker,r.company_name,r.fiscal_period,r.filing_day,r.released_at,r.verification_status as result_status,
    m.metric_key,m.accounting_basis,m.period_basis,m.value_numeric,m.unit,m.source_url,m.captured_at
  from public.issuer_earnings_metrics m join public.issuer_earnings_results r on r.id=m.result_id
  where m.verification_status='verified' and m.value_numeric is not null and m.captured_at<=now()
    and r.ticker ~ '^[A-Z][A-Z0-9.-]{0,15}$' and length(r.company_name) between 1 and 120
    and length(r.fiscal_period) between 1 and 60 and length(m.accounting_basis) between 1 and 80
    and length(m.period_basis) between 1 and 60 and length(m.unit) between 1 and 30
    and m.source_url like 'https://%' and length(m.source_url)<=2048
    and m.metric_key in ('revenue','net_income','operating_income','diluted_eps','free_cash_flow','operating_cash_flow','capital_expenditure','cash_and_equivalents','long_term_debt','short_term_debt','gross_margin_pct','inventory','accounts_receivable','core_ffo_per_share','core_ffo_guidance_mid','same_property_noi_growth_pct','blended_rent_growth_pct','home_sales_gross_margin_pct')
  order by m.captured_at desc,r.ticker,r.fiscal_period,m.metric_key,m.accounting_basis,m.source_url
  limit 500
 ) e),'[]'::jsonb),'sharedMarket',coalesce((select jsonb_agg(to_jsonb(q)) from (select p.ticker,p.observed_on,p.price,p.currency,p.source_name,p.source_url,p.timestamp_basis from public.power_stack_quote_observations p join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=p.owner_user_id where p.ticker in ('MWA','XYL','PNR','AWK','WTS','AMZN','GOOGL','MSFT','META','AAPL','IBM','CI','IBB','XBI','CVS','MAA','O','INVH','PLD','PANW','CRWD','FTNT','BUG','NET','CEG','BWXT','VST','NUKZ','SMR','CCJ','GEV','NVDA','MU','AVGO','AMD','ORCL','CRWV','NBIS','GRAB','VGIT','TLT','SGOV','TTWO','TSLA','XOM') and p.currency='USD' and p.timestamp_basis='source_observation' and p.observed_on between current_date-14 and current_date and p.price>0 order by p.observed_on desc,p.ticker limit 400) q),'[]'::jsonb))
$$;
revoke all on function public.pareto_cache_research_context() from public,anon,authenticated;
grant execute on function public.pareto_cache_research_context() to service_role;
commit;
