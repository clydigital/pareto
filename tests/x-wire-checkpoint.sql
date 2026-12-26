-- Run as the project owner on a disposable database or in an isolated transaction.
-- No network calls, no scheduled actions, and no writes left behind.
begin;
do $$
declare
 stamp timestamptz := statement_timestamp()-interval '5 minutes';
 fixture jsonb;
 n integer;
begin
 if pareto_research_private.xwire_topic('military refueling tankers') <> 'OTHER'
 or pareto_research_private.xwire_topic('oil tankers') <> 'ENERGY'
 or pareto_research_private.xwire_topic('home prices adjusted for inflation') <> 'GROWTH'
 or pareto_research_private.xwire_topic('CPI release') <> 'INFLATION'
 or pareto_research_private.xwire_topic('earnings guidance') <> 'EARNINGS'
 or pareto_research_private.xwire_topic('export control hearing') <> 'POLICY'
 then raise exception 'topic mismatch'; end if;
 fixture := jsonb_build_object('id','9999999999999999999999991','handle','macropaperr',
 'url','https://x.com/macropaperr/status/9999999999999999999999991',
 'provider','FxEmbed','attribution','THIRD_PARTY_ONLY','text','Inflation',
 'publishedAt',to_char(stamp,'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'retrievedAt',to_char(stamp+interval '1 minute','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
 'visualCandidates',jsonb_build_array(
  jsonb_build_object('scope','POST_ATTACHMENT','status','UNVERIFIED_LINK','url','https://pbs.twimg.com/media/a.jpg?name=orig'),
  jsonb_build_object('scope','POST_ATTACHMENT','status','UNVERIFIED_LINK','url','https://pbs.twimg.com.example/media/a.jpg')));

 n := pareto_research_private.xwire_capture(jsonb_build_object('posts',jsonb_build_array(fixture,
  fixture || '{"id":"9999999999999999999999992","url":"https://x.com/macropaperr/status/9999999999999999999999992","publishedAt":"2099-01-01T00:00:00Z"}'::jsonb,
  fixture || '{"id":"9999999999999999999999993","url":"https://x.com/macropaperr/status/9999999999999999999999993","handle":"Other"}'::jsonb,
  fixture || '{"id":"9999999999999999999999994","url":"https://x.com/macropaperr/status/9999999999999999999999994","publishedAt":"2026-02-31T12:05:00Z"}'::jsonb)),1);
 if n<>1 or not exists(select 1 from pareto_research_private.xwire_checkpoint where post_id=fixture->>'id'
  and topic='INFLATION' and photos=array['https://pbs.twimg.com/media/a.jpg?name=orig'] and note is null)
 then raise exception 'validation failed'; end if;
 if pareto_research_private.xwire_capture(jsonb_build_object('posts',jsonb_build_array(fixture)),2)<>0
 then raise exception 'duplicate'; end if;
 if jsonb_array_length(pareto_research_private.xwire_brief('OTHER')->'leads')<>0
 or jsonb_array_length(pareto_research_private.xwire_brief('EVENTS')->'leads')>3
 or jsonb_array_length(pareto_research_private.xwire_brief('MACRO')->'leads')>3
 then raise exception 'brief limit'; end if;
end $$;
select 'PASS' as result;
rollback;
