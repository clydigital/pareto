begin;
-- Unified research display. Original archives remain canonical; the display contains no private account or provider raw-feed data.
create table public.pareto_research_display (
 key text primary key check(key ~ '^(context|thesis|edition|report:[A-Za-z0-9][A-Za-z0-9_-]{0,99})$'),
 payload jsonb not null check(jsonb_typeof(payload)='object' and octet_length(payload::text)<=1800000),
 body text check(body is null or (length(body) between 1 and 100000 and body !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|docs\.google\.com|notion\.(so|com)|password|secret[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))')),
 updated_at timestamptz not null default now()
);
alter table public.pareto_research_display enable row level security;
revoke all on public.pareto_research_display from public,anon,authenticated;
grant select on public.pareto_research_display to anon,authenticated;
grant select,insert,update,delete on public.pareto_research_display to service_role;
create policy pareto_research_display_read on public.pareto_research_display for select to anon,authenticated using(true);
create function public.pareto_sync_research_display() returns trigger
language plpgsql security invoker set search_path='' as $$
declare k text; p jsonb; bad text := '([[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|docs\.google\.com|notion\.(so|com)|password|secret[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))'; m jsonb;
begin
 if tg_table_name='pareto_dashboard_snapshot' then
  if new.snapshot is null then return new; end if;
  k:='context';
  select coalesce(jsonb_object_agg(a,b),'{}'::jsonb) into p from jsonb_each(new.snapshot) e(a,b)
  where a in ('generatedAt','expectedSession','calendar','fundamentals','intelligence','earningsArchive');
  p:=p||jsonb_build_object('official',jsonb_build_object('positioning',coalesce(new.snapshot#>'{official,positioning}','[]'::jsonb),'changes',coalesce(new.snapshot#>'{official,changes}','[]'::jsonb),'receipt','{}'::jsonb));
  -- Keep measured public-agency observations, excluding restricted third-party credit series.
  m:=new.snapshot->'macro';
  if jsonb_typeof(m)='object' then
   select jsonb_agg(case when v->>'id' in ('US_HY_OAS','US_CCC_OAS') then v||jsonb_build_object('value',null,'change1',null,'change3',null,'change5',null,'date',null,'status','UNAVAILABLE','source','Redistribution not established','url',null) else v end order by ord) into m
   from jsonb_array_elements(m->'metrics') with ordinality t(v,ord);
   p:=p||jsonb_build_object('macro',(new.snapshot->'macro')||jsonb_build_object('metrics',coalesce(m,'[]'::jsonb),'coverage',jsonb_build_object('available',(select count(*) from jsonb_array_elements(coalesce(m,'[]'::jsonb)) v where v->'value'<>'null'::jsonb),'total',jsonb_array_length(coalesce(m,'[]'::jsonb)))));
  end if;
 elsif tg_table_name='pareto_thesis_memory' then
  k:='thesis';
  p:=jsonb_build_object('refreshed_at',new.refreshed_at,'versions',coalesce((select jsonb_agg(v) from jsonb_array_elements(new.versions) v where v::text !~* bad),'[]'::jsonb),'regimes',coalesce((select jsonb_agg(v) from jsonb_array_elements(new.regimes) v where v::text !~* bad),'[]'::jsonb));
 elsif tg_table_name='pareto_research_editions' then
  k:='edition';
  p:=jsonb_build_object('edition_id',new.edition_id,'as_of',new.as_of,'published_at',new.published_at,'edition_hash',new.edition_hash,'edition',new.edition);
  if exists(select 1 from public.pareto_research_display where key=k and (payload->>'as_of')::timestamptz>new.as_of) then return new; end if;
 elsif tg_table_name='pareto_research_report_index' then
  k:='report:'||new.marker;
  p:=jsonb_build_object('lane',new.lane,'marker',new.marker,'report_day',new.report_day,'status',new.status,'title',new.title,'summary',new.summary,'limitations',new.limitations,'review_candidates',new.review_candidates);
 else return new;
 end if;
 if p::text ~* bad then return new; end if;
 insert into public.pareto_research_display(key,payload) values(k,p)
 on conflict(key) do update set payload=excluded.payload,updated_at=now();
 return new;
end $$;
revoke all on function public.pareto_sync_research_display() from public,anon,authenticated;
grant execute on function public.pareto_sync_research_display() to service_role;
create trigger pareto_display_snapshot after insert or update of snapshot on public.pareto_dashboard_snapshot for each row execute function public.pareto_sync_research_display();
create trigger pareto_display_thesis after insert or update of versions,regimes on public.pareto_thesis_memory for each row execute function public.pareto_sync_research_display();
create trigger pareto_display_edition after insert on public.pareto_research_editions for each row execute function public.pareto_sync_research_display();
create trigger pareto_display_report after insert or update on public.pareto_research_report_index for each row execute function public.pareto_sync_research_display();
update public.pareto_dashboard_snapshot set snapshot=snapshot where singleton and snapshot is not null;
update public.pareto_thesis_memory set versions=versions where singleton;
update public.pareto_research_report_index set summary=summary;
insert into public.pareto_research_display(key,payload)
select 'edition',jsonb_build_object('edition_id',edition_id,'as_of',as_of,'published_at',published_at,'edition_hash',edition_hash,'edition',edition)
from public.pareto_research_editions where edition::text !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|docs\.google\.com|notion\.(so|com)|password|secret[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))' order by as_of desc limit 1
on conflict(key) do nothing;
commit;
