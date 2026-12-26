-- Private, read-only desk inputs and narrow wrappers around the existing outbox.
-- Nothing here writes to Google, publishes a report, calls a provider or schedules a job.
create or replace function pareto_research_private.desk_brief(p_lane text)
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog as $desk$
declare
  s jsonb; rev bigint; saved timestamptz; day text; cal jsonb; result jsonb;
begin
  if p_lane is null or p_lane not in ('MACRO','CREATOR','EVENTS','INVESTIGATION') then raise exception 'INVALID_BRIEF_LANE'; end if;
  if p_lane='CREATOR' then
    return jsonb_build_object('asOf',now(),'scope','Recently reviewed IDs only; use discovery receipts for new videos',
      'reviewed',coalesce((select jsonb_agg(to_jsonb(x)) from (
        select split_part(key,':',2) as video_id,payload#>>'{record,publisher}' as publisher,
          payload->>'reviewedAt' as reviewed_at,payload->>'sourceReportMarker' as parent,
          j.state as delivery_state
        from public.pareto_creator_review_cards k left join pareto_research_private.delivery_jobs j
        on j.marker=k.payload->>'sourceReportMarker'
        where k.key ~ '^creator-video:[A-Za-z0-9_-]{11}$' and k.updated_at>=now()-interval '7 days'
        order by k.updated_at desc,k.key limit 40
      ) x),'[]'::jsonb));
  end if;
  select snapshot,revision,committed_at into strict s,rev,saved from public.pareto_dashboard_snapshot where singleton;
  day:=s->>'expectedSession';
  select coalesce(jsonb_agg(e order by e->>'scheduledAt',e->>'id'),'[]'::jsonb) into cal from (
    select jsonb_strip_nulls(v-'forecasts'-'releases'-'scheduleBasis'-'timeMode') as e from jsonb_array_elements(s#>'{calendar,events}') v
    where v->>'scheduledAt' >= to_char(now() at time zone 'UTC'-interval '5 days','YYYY-MM-DD')
      and v->>'scheduledAt' < to_char(now() at time zone 'UTC'+interval '8 days','YYYY-MM-DD')
    order by v->>'scheduledAt',v->>'id' limit 15
  ) bounded;
  result:=jsonb_build_object('asOf',now(),'revision',rev,'committedAt',saved,'expectedSession',day,
    'sessionBasis','Snapshot expectation only. Check latest completed session and release clocks before use.',
    'calendar',cal);
  result:=result||jsonb_build_object('macro',coalesce((select jsonb_agg(jsonb_strip_nulls(v-'label'-'change3'-'change5') order by v->>'id')
    from jsonb_array_elements(s#>'{macro,metrics}') v where v->>'id' in
    ('US_PCE_MOM','US_CORE_PCE_MOM','US_PCE_YOY','US_CORE_PCE_YOY','US_CPI_YOY','US_CORE_CPI_YOY','US_PPI_MOM',
     'US_PAYROLLS','US_UNEMPLOYMENT','US_INITIAL_CLAIMS','US_ISM_MFG','US_ISM_SERVICES','FED_UPPER','ECB_DEPOSIT',
     'US02Y','US10Y','US30Y','US10Y_REAL','US_10_2','US_30_2','DE02Y','JP02Y','US_HY_OAS','US_CCC_OAS',
     'WTI_SPOT','BRENT_SPOT','EIA_CRUDE_STOCKS','EIA_CRUDE_STOCK_CHANGE','EIA_SPR','EIA_CRUDE_PRODUCTION','EIA_REFINERY_INPUT')
     and (p_lane<>'EVENTS' or v->>'id' in ('US_PCE_MOM','US_CORE_PCE_MOM','US_CPI_YOY','US_CORE_CPI_YOY','US_PAYROLLS',
        'US_UNEMPLOYMENT','FED_UPPER','US10Y','EIA_CRUDE_STOCK_CHANGE','EIA_SPR','EIA_CRUDE_PRODUCTION'))),'[]'::jsonb));
  if p_lane='EVENTS' then return result; end if;
  -- The live contract owns all eligibility decisions. Include gaps, not provisional signals.
  result:=result||jsonb_build_object('cashTape',jsonb_build_object(
    'session',s#>'{bulkMarket,session}','source',s#>'{bulkMarket,source}','url',s#>'{bulkMarket,sourceUrl}',
    'limitation',s#>'{bulkMarket,limitation}','sessions',s#>'{bulkMarket,sessions}',
    'rows',coalesce((select jsonb_agg(jsonb_build_object('symbol',x.sym,'close',x.px,'returnsPct',x.ret,
       'techStatus',coalesce(t.qualification,'NO_TECHNICAL_ROW'),
       'technicalClose',case when t.qualification='CLOSE_BASIS_MISMATCH' then t.technical_close end,
       'D20',case when t.qualified_for_shared_review then jsonb_build_array(round((t.d20->>'ema')::numeric,3),t.d20->>'band') end,
       'D50',case when t.qualified_for_shared_review then jsonb_build_array(round((t.d50->>'ema')::numeric,3),t.d50->>'band') end,
       'stochD',case when t.qualified_for_shared_review then round((t.daily_momentum->>'d')::numeric,2) end) order by x.sym)
     from (select v->>'symbol' sym, v->'close' px, v->'returns' ret
       from jsonb_array_elements(s#>'{bulkMarket,rows}') v
       where v->>'status'='COMPLETED_CLOSE' and v->>'session'=day and v->>'source'=s#>>'{bulkMarket,source}'
       and v->>'symbol' in ('SPY','QQQ','IWM','RSP','SMH','HYG','LQD','GLD','UUP','USO','TLT','XLB','XLC','XLE','XLF','XLI','XLK','XLP','XLRE','XLU','XLV','XLY')
       and jsonb_typeof(v->'close')='number' and (v->>'close')::numeric>0
     ) x left join (with validated as materialized (select symbol, qualification, technical_close, qualified_for_shared_review, d20,d50,daily_momentum
          from pareto_research_private.unified_daily_technicals
          where revision=rev and qualification<>'IDENTITY_CONFLICT'
          and symbol in ('SPY','QQQ','IWM','RSP','SMH','HYG','LQD','GLD','UUP','USO','TLT','XLB','XLC','XLE','XLF','XLI','XLK','XLP','XLRE','XLU','XLV','XLY'))
          select * from validated) t on t.symbol=x.sym),'[]'::jsonb)));
  return result||jsonb_build_object('compass',s->'compassQuotes','liquidity',jsonb_build_object('status',s#>'{macro,liquidity,status}','basis',s#>'{macro,liquidity,basis}','latest',s#>'{macro,liquidity,latest}','w1',s#>'{macro,liquidity,changes,w1}'),
    'fx',coalesce((select jsonb_agg(jsonb_strip_nulls(case when v#>>'{bands,20D,position}'='INSUFFICIENT_HISTORY' and v#>>'{bands,50D,position}'='INSUFFICIENT_HISTORY' and v#>>'{bands,20W,position}'='INSUFFICIENT_HISTORY' and v#>>'{bands,50W,position}'='INSUFFICIENT_HISTORY' then (v-'bands')||jsonb_build_object('bandStatus','INSUFFICIENT_HISTORY') else v end) order by v->>'pair',v->>'tenor') from
     jsonb_array_elements(s#>'{macro,yieldDifferentials}') v where v->>'pair' in ('EURUSD','USDJPY','GBPUSD','USDCAD','AUDUSD','USDCHF','NZDUSD')
     and v->>'tenor' in ('2','10')),'[]'::jsonb),
    'CFTC',jsonb_build_object('status',s#>'{keylessMacro,tff,status}','checked',s#>'{keylessMacro,tff,successAt}',
       'positionDate',s#>'{keylessMacro,tff,value,rows,0,date}','TICstatus',s#>'{keylessMacro,tic,status}'));
end $desk$;

create or replace function pareto_research_private.start_brief(p_lane text,p_slot timestamptz default null)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $start$
declare result jsonb; j pareto_research_private.delivery_jobs%rowtype;
begin
  if p_lane is null or p_lane not in ('EVENTS','MACRO','INVESTIGATION','CREATOR') then raise exception 'INVALID_BRIEF_LANE'; end if;
  result:=pareto_research_private.start_slot(p_lane,p_slot);
  if result->>'state'<>'EXPECTED' then return result; end if;
  if result->>'draft_frozen'='true' then
    select * into strict j from pareto_research_private.delivery_jobs where marker=result#>>'{slot,marker}';
    return result||jsonb_build_object('draft',j.draft_body,'metadata',j.draft_metadata);
  end if;
  begin
    return result||jsonb_build_object('brief',pareto_research_private.desk_brief(p_lane));
  exception when others then
    -- A broken input is not allowed to roll back a successfully registered obligation.
    return result||jsonb_build_object('brief_status','BRIEF_UNAVAILABLE','sqlstate',sqlstate);
  end;
end $start$;

create or replace function pareto_research_private.freeze_brief(p_marker text,p_status text,p_title text,p_summary text,p_limitations text,p_text text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $freeze$
declare j pareto_research_private.delivery_jobs%rowtype; md jsonb; body text; result jsonb;
begin
  select * into strict j from pareto_research_private.delivery_jobs where marker=p_marker for update;
  if j.lane not in ('MACRO','CREATOR','EVENTS','INVESTIGATION') or j.due_at is null or j.state is distinct from 'EXPECTED' and j.draft_metadata is null
      or p_text is null or btrim(p_text)='' or right(p_text,1) in (chr(10),chr(13)) then raise exception 'INVALID_BRIEF'; end if;
  md:=jsonb_build_object('marker',j.marker,'lane',j.lane,'report_day',j.report_day::text,
    'status',p_status,'title',p_title,'summary',p_summary,'limitations',p_limitations);
  body:='MARKER: '||j.marker||chr(10)||'LANE: '||j.lane||chr(10)||'REPORT_DAY: '||j.report_day::text||
    chr(10)||'STATUS: '||p_status||chr(10)||'TITLE: '||p_title||chr(10)||'SUMMARY: '||p_summary||
    chr(10)||'LIMITATIONS: '||p_limitations||chr(10)||chr(10)||p_text;
  result:=pareto_research_private.freeze_archive(md,body);
  select * into strict j from pareto_research_private.delivery_jobs where marker=p_marker;
  if (j.draft_metadata,j.draft_body) is distinct from (md,body) then raise exception 'BRIEF_READBACK_MISMATCH'; end if;
  return result||jsonb_build_object('body',j.draft_body,'metadata',j.draft_metadata,'exact',true);
end $freeze$;

-- The caller must independently verify native Docs, owner, parent and exact text BEFORE this call.
-- A document ID alone is never an archive receipt. Preserve the original exact enqueue guard.
create or replace function pareto_research_private.submit_brief(p_marker text,p_document_id text,p_verified_body text)
returns jsonb language plpgsql security invoker set search_path=pg_catalog as $submit$
declare j pareto_research_private.delivery_jobs%rowtype; md jsonb; result jsonb;
begin
  if p_document_id is null or p_document_id !~ '^[A-Za-z0-9_-]{10,150}$' then raise exception 'INVALID_DOCUMENT_ID'; end if;
  select * into strict j from pareto_research_private.delivery_jobs where marker=p_marker for update;
  if j.lane not in ('MACRO','CREATOR','EVENTS','INVESTIGATION') or j.draft_metadata is null or j.draft_frozen_at is null
    or j.draft_body is null or j.draft_body is distinct from p_verified_body then raise exception 'ARCHIVE_BODY_MISMATCH'; end if;
  md:=j.draft_metadata||jsonb_build_object('report_url','https://docs.google.com/document/d/'||p_document_id||'/edit');
  result:=pareto_research_private.enqueue_delivery(md,j.draft_body);
  select * into strict j from pareto_research_private.delivery_jobs where marker=p_marker;
  if (j.frozen_report,j.frozen_body) is distinct from (md,p_verified_body) then raise exception 'SUBMISSION_READBACK_MISMATCH'; end if;
  return result||jsonb_build_object('exact',true,'body_chars',length(j.frozen_body));
end $submit$;

revoke all on function pareto_research_private.desk_brief(text) from public,anon,authenticated,service_role,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.desk_brief(text) to postgres;
revoke all on function pareto_research_private.start_brief(text,timestamptz) from public,anon,authenticated,service_role,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.start_brief(text,timestamptz) to postgres;
revoke all on function pareto_research_private.freeze_brief(text,text,text,text,text,text) from public,anon,authenticated,service_role,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.freeze_brief(text,text,text,text,text,text) to postgres;
revoke all on function pareto_research_private.submit_brief(text,text,text) from public,anon,authenticated,service_role,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.submit_brief(text,text,text) to postgres;
