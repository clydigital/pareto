begin;
-- Public research projection, separate from all owner-only tables. No direct
-- anonymous access to the original feed, private report index or snapshots.
create table public.pareto_public_creator_feed (
 singleton boolean primary key default true check(singleton),
 refreshed_at timestamptz not null,
 records jsonb not null check(jsonb_typeof(records)='array' and jsonb_array_length(records)<=150 and octet_length(records::text)<=2000000)
);
alter table public.pareto_public_creator_feed enable row level security;
revoke all on public.pareto_public_creator_feed from public,anon,authenticated;
grant select on public.pareto_public_creator_feed to anon,authenticated;
grant select,insert,update on public.pareto_public_creator_feed to service_role;
create policy public_creator_read on public.pareto_public_creator_feed for select to anon,authenticated using (singleton);
-- An allowlisted editorial projection only. Reject possible personal/private
-- content and non-source URLs rather than copy raw records wholesale.
create function public.pareto_project_public_creator_feed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.refreshed_at is null then return new; end if;
 insert into public.pareto_public_creator_feed(singleton,refreshed_at,records)
 select true,new.refreshed_at,coalesce(jsonb_agg(jsonb_build_object(
 'id',r->'id','kind',r->'kind','publisher',r->'publisher','title',r->'title','url',r->'url',
 'publishedAt',r->'publishedAt','retrievedAt',r->'retrievedAt','summary',r->'summary',
 'whyItMatters',r->'whyItMatters','countercase',r->'countercase','nextCheck',r->'nextCheck',
 'transcriptStatus',r->'transcriptStatus','summaryBasis',r->'summaryBasis',
 'claims',r->'claims','creatorDetails',r->'creatorDetails','upstreamState',r->'upstreamState'
 ) order by r->>'publishedAt' desc),'[]'::jsonb)
 from jsonb_array_elements(new.records) r
 where r->>'kind'='CREATOR' and r->>'publisher' in ('StockedUp','Wall Street Truth Bombs','FXEvolution','TraderNick','MeetKevin','ClearValueTax')
 and r->>'id' ~ '^bb-youtube-[A-Za-z0-9_-]{11}$'
 and r->>'url' = 'https://www.youtube.com/watch?v='||substring(r->>'id' from 12)
 and (r-'url')::text !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|https?://|api[_ -]?key|password|secret[_ -]?key|private (portfolio|account|holding|position)|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))'
 on conflict(singleton) do update set refreshed_at=excluded.refreshed_at, records=excluded.records;
 return new;
end $$;
revoke all on function public.pareto_project_public_creator_feed() from public,anon,authenticated;
grant execute on function public.pareto_project_public_creator_feed() to service_role;
create trigger pareto_public_creator_refresh after insert or update of records,refreshed_at on public.pareto_creator_feed
for each row execute function public.pareto_project_public_creator_feed();
-- Separate source-attributed story dossiers written only by the authorized
-- research process after full private report readback. No private URLs or
-- account data; no anonymous writes. Keep originals and source dates.
create table public.pareto_public_creator_dossiers (
 video_id text primary key check(video_id ~ '^[A-Za-z0-9_-]{11}$'),
 publisher text not null check(publisher in ('StockedUp','Wall Street Truth Bombs','FXEvolution','TraderNick','MeetKevin','ClearValueTax')),
 published_at timestamptz not null,
 reviewed_at timestamptz not null check(reviewed_at>=published_at),
 rows jsonb not null check(jsonb_typeof(rows)='array' and jsonb_array_length(rows) between 1 and 30 and octet_length(rows::text)<=32000),
 quality text not null check(length(quality) between 1 and 1200),
 check((rows::text||quality) !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}|docs\.google\.com|notion\.(so|com)|api[_ -]?key|password|secret[_ -]?key|private (portfolio|account|holding|position)|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))')
);
alter table public.pareto_public_creator_dossiers enable row level security;
revoke all on public.pareto_public_creator_dossiers from public,anon,authenticated;
grant select on public.pareto_public_creator_dossiers to anon,authenticated;
grant select,insert,update on public.pareto_public_creator_dossiers to service_role;
create policy public_creator_dossier_read on public.pareto_public_creator_dossiers for select to anon,authenticated using (true);
-- Backfill through the same trigger without changing the source timestamp.
update public.pareto_creator_feed set records=records where singleton and refreshed_at is not null;
commit;
