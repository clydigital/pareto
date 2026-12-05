begin;
create table public.pareto_creator_feed (
 singleton boolean primary key default true check(singleton),
 refreshed_at timestamptz,
 records jsonb not null default '[]'::jsonb check(jsonb_typeof(records)='array' and jsonb_array_length(records)<=150 and octet_length(records::text)<=500000)
);
insert into public.pareto_creator_feed(singleton) values(true);
alter table public.pareto_creator_feed enable row level security;
revoke all on public.pareto_creator_feed from public,anon,authenticated,service_role;
grant select on public.pareto_creator_feed to authenticated,service_role;
grant update(refreshed_at,records) on public.pareto_creator_feed to service_role;
create policy pareto_creator_owner_read on public.pareto_creator_feed for select to authenticated using (
 exists(select 1 from public.pareto_dashboard_snapshot d where d.singleton and d.owner_id=(select auth.uid()))
);
create function public.pareto_cache_creator_refresh() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare items jsonb; old_at timestamptz; reviewed_count integer;
begin
 select refreshed_at into old_at from public.pareto_creator_feed where singleton for update;
 if old_at is not null and old_at>now()-interval '30 minutes' then return jsonb_build_object('status','CACHED'); end if;
 with eligible as (
 select external_id, case publisher when 'FX Evolution' then 'FXEvolution' when 'Wall Street Truthbombs' then 'Wall Street Truth Bombs' when 'Clear Value Tax' then 'ClearValueTax' else publisher end as creator,
 title,published_at,created_at,updated_at,transcript_interpreted_at,recontextualized_summary,creator_logic,transcript_job_status,
 (transcript_status='ready' and transcript_job_status='completed' and video_review_status='reviewed'
 and transcript_interpreted_at between published_at and now() and transcript_retrieved_at between published_at and transcript_interpreted_at
 and transcript_evidence_id is not null and length(btrim(coalesce(recontextualized_summary,'')))>30) is true as reviewed
 from public.research_intake_items
 where item_type='video' and publisher in ('StockedUp','Wall Street Truthbombs','Wall Street Truth Bombs','FX Evolution','FXEvolution','TraderNick','MeetKevin','ClearValueTax','Clear Value Tax')
 and external_id~'^[A-Za-z0-9_-]{11}$'
 and url in ('https://www.youtube.com/watch?v='||external_id,'https://youtube.com/watch?v='||external_id)
 and published_at between now()-interval '30 days' and now()
 and created_at<=now() and length(btrim(coalesce(title,'')))>0
 ), unique_videos as (
 select distinct on (external_id) * from eligible order by external_id,reviewed desc,updated_at desc nulls last
 ), ranked as (
 select *,row_number() over(partition by creator order by published_at desc,external_id) as rn from unique_videos
 )
 select coalesce(jsonb_agg(jsonb_build_object(
 'id','bb-youtube-'||external_id,'title',left(title,200),'publisher',creator,'kind','CREATOR',
 'url','https://www.youtube.com/watch?v='||external_id,'publishedAt',published_at,
 'retrievedAt',case when reviewed then transcript_interpreted_at else greatest(published_at,created_at) end,
 'summary',case when reviewed then left(btrim(recontextualized_summary),1000) else 'Video discovered in Bluebelly; no completed transcript-based review available.' end,
 'whyItMatters',case when reviewed then 'Imported Bluebelly transcript-based review; inspect the original before relying on its interpretation.' else 'Retrieval or review remains outstanding in the upstream worker.' end,
 'countercase',case when reviewed then 'Upstream interpretation, not independent validation of claims; transcript completeness not established here.' else 'No creator argument inferred from metadata.' end,
 'nextCheck',case when reviewed then 'Compare with newer source-dated evidence and prior creator views.' else 'Await upstream transcript retry or review; do not mark consumed.' end,
 'transcriptStatus',case when reviewed then 'PARTIAL' else 'UNAVAILABLE' end,
 'summaryBasis',case when reviewed then 'TRANSCRIPT' else 'METADATA_ONLY' end,
 'claims',case when reviewed and length(btrim(coalesce(creator_logic,'')))>0 then jsonb_build_array(jsonb_build_object('text',left(btrim(creator_logic),500),'kind','INTERPRETATION')) else '[]'::jsonb end,
 'instruments','[]'::jsonb,'themes','[]'::jsonb,
 'upstreamState',case when transcript_job_status in ('pending','running','retryable','blocked','completed','failed') then transcript_job_status else 'unknown' end
 ) order by published_at desc,external_id),'[]'::jsonb),count(*) filter(where reviewed)
 into items,reviewed_count from ranked where rn<=25;
 if jsonb_array_length(items)=0 then return jsonb_build_object('status','NO_SOURCE_RECORDS');end if;
 update public.pareto_creator_feed set refreshed_at=now(),records=items where singleton;
 return jsonb_build_object('status','REFRESHED','records',jsonb_array_length(items),'reviewed',reviewed_count);
end
$$;
revoke all on function public.pareto_cache_creator_refresh() from public,anon,authenticated;
grant execute on function public.pareto_cache_creator_refresh() to service_role;
commit;
