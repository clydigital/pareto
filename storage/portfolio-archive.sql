-- Read-only, minimized projection of existing private portfolio snapshots.
-- Never copy historic quantities into the canonical market snapshot.
begin;
create view public.pareto_portfolio_archive with (security_invoker=true,security_barrier=true) as
select s.snapshot_as_of,s.imported_at,s.snapshot->>'holdingsAsOf' as holdings_as_of,s.snapshot->>'watchlistAsOf' as watchlist_as_of,
 coalesce((select jsonb_agg(jsonb_build_object('ticker',left(h->>'ticker',24),'name',left(h->>'name',100),'market',left(h->>'market',40),'currency',h#>>'{position,currency}','quantity',case when jsonb_typeof(h#>'{position,quantity}')='number' then h#>'{position,quantity}' else null end,'averageCost',case when jsonb_typeof(h#>'{position,averageCost}')='number' then h#>'{position,averageCost}' else null end,'quantityAsOf',h#>>'{position,quantityAsOf}','notReconfirmed',h->'positionQuantityNotReconfirmed') order by ord) from jsonb_array_elements(case when jsonb_typeof(s.snapshot->'holdings')='array' then s.snapshot->'holdings' else '[]'::jsonb end) with ordinality as a(h,ord) where ord<=100),'[]'::jsonb) as holdings,
 coalesce((select jsonb_agg(jsonb_build_object('ticker',left(w->>'ticker',24),'name',left(w->>'name',100),'market',left(w->>'market',40),'theme',left(w->>'theme',100)) order by ord) from jsonb_array_elements(case when jsonb_typeof(s.snapshot->'watchlist')='array' then s.snapshot->'watchlist' else '[]'::jsonb end) with ordinality as a(w,ord) where ord<=200),'[]'::jsonb) as watchlist
from public.power_stack_owner_snapshots s
join public.pareto_dashboard_snapshot d on d.singleton and d.owner_id=s.owner_user_id
where s.owner_user_id=(select auth.uid())
order by s.snapshot_as_of desc,s.imported_at desc limit 1;
revoke all on public.pareto_portfolio_archive from public,anon,authenticated;
grant select on public.pareto_portfolio_archive to authenticated;
commit;
