begin;
-- Owner-only derived cache: retain original 150-video cap, increase byte budget for bounded review excerpts.
alter table public.pareto_creator_feed drop constraint pareto_creator_feed_records_check, add constraint pareto_creator_feed_records_check check (jsonb_typeof(records)='array' and jsonb_array_length(records)<=150 and octet_length(records::text)<=2000000);
create or replace function public.pareto_cache_creator_refresh() returns jsonb
language plpgsql security invoker set search_path='' as $$
declare items jsonb; old_at timestamptz; reviewed_count integer;
begin
 select refreshed_at into old_at from public.pareto_creator_feed where singleton for update;
 if old_at is not null and old_at>now()-interval '30 minutes' then return jsonb_build_object('status','CACHED'); end if;
 with eligible as (
 select external_id, case publisher when 'FX Evolution' then 'FXEvolution' when 'Wall Street Truthbombs' then 'Wall Street Truth Bombs' when 'Clear Value Tax' then 'ClearValueTax' else publisher end as creator,
 title,published_at,created_at,updated_at,transcript_interpreted_at,recontextualized_summary,creator_logic,transcript_job_status,claim_checks,expert_notes,transcript_motion_leads,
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
 'whyItMatters',case when reviewed then coalesce(nullif(left(btrim(creator_logic),1200),''),'Detailed market reasoning not extracted in this review.') else 'Retrieval or review remains outstanding in the upstream worker.' end,
 'countercase',case when reviewed then coalesce((select left(n->>'note',500) from jsonb_array_elements(case when jsonb_typeof(expert_notes)='array' then expert_notes else '[]'::jsonb end) n where n->>'kind'='countercase' and length(btrim(n->>'note'))>0 limit 1),'Upstream interpretation, not independent validation of claims; transcript completeness not established here.') else 'No creator argument inferred from metadata.' end,
 'nextCheck',case when reviewed then coalesce((select left(n->>'note',500) from jsonb_array_elements(case when jsonb_typeof(expert_notes)='array' then expert_notes else '[]'::jsonb end) n where n->>'kind'='research_question' and length(btrim(n->>'note'))>0 limit 1),'Compare with newer source-dated evidence and prior creator views.') else 'Await upstream transcript retry or review; do not mark consumed.' end,
 'transcriptStatus',case when reviewed then 'PARTIAL' else 'UNAVAILABLE' end,
 'summaryBasis',case when reviewed then 'TRANSCRIPT' else 'METADATA_ONLY' end,
 'claims',case when reviewed and length(btrim(coalesce(creator_logic,'')))>0 then jsonb_build_array(jsonb_build_object('text',left(btrim(creator_logic),500),'kind','INTERPRETATION')) else '[]'::jsonb end,
 'instruments','[]'::jsonb,'themes','[]'::jsonb,
 'creatorDetails',case when reviewed then jsonb_build_object(
 'logic',nullif(left(btrim(creator_logic),1200),''),
 'claims',(select coalesce(jsonb_agg(jsonb_build_object('text',left(c->>'claim',600),'check',left(c->>'verificationTarget',400),'verificationNeeded',c->'verificationNeeded')),'[]'::jsonb) from (select c from jsonb_array_elements(case when jsonb_typeof(claim_checks)='array' then claim_checks else '[]'::jsonb end) c where length(btrim(c->>'claim'))>0 limit 10) q),
 'notes',(select coalesce(jsonb_agg(jsonb_build_object('kind',left(n->>'kind',60),'text',left(n->>'note',600))),'[]'::jsonb) from (select n from jsonb_array_elements(case when jsonb_typeof(expert_notes)='array' then expert_notes else '[]'::jsonb end) n where length(btrim(n->>'kind'))>0 and length(btrim(n->>'note'))>0 limit 10) q),
 'topics',(select coalesce(jsonb_agg(topic),'[]'::jsonb) from (select distinct left(e,100) topic from jsonb_array_elements(case when jsonb_typeof(transcript_motion_leads)='array' then transcript_motion_leads else '[]'::jsonb end) m cross join lateral jsonb_array_elements_text(case when jsonb_typeof(m->'entities')='array' then m->'entities' else '[]'::jsonb end) e where length(btrim(e))>0 order by topic limit 16) q)
 ) else null end,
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

-- Derived cache only. Rebuild from retained source records at the new scope; no archive deletion.
update public.pareto_creator_feed set refreshed_at=null where singleton;
select public.pareto_cache_creator_refresh();

commit;
