-- Atomic research delivery after the operator verifies the private Drive archive.
-- No new table, public write grant, service credential, or scheduling.
begin;
create function public.pareto_deliver_research_report(p_report jsonb,p_body text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 v_owner uuid; v_marker text; v_key text; v_day date; v_lane text; v_status text;
 v_title text; v_url text; v_summary text; v_limitations text;
 v_index public.pareto_research_report_index%rowtype;
 v_display public.pareto_research_display%rowtype;
 v_payload jsonb; v_existing boolean; v_display_exists boolean; v_result text;
 v_bad constant text := '([[:alnum:]._%+-]+@[[:alnum:].-]+[.][a-z]{2,}|docs[.]google[.]com|notion[.](so|com)|password|secret[_ -]?key|api[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))';
begin
 if p_report is null or jsonb_typeof(p_report)<>'object' or octet_length(p_report::text)>12000
 or p_body is null or char_length(p_body) not between 1 and 100000 or btrim(p_body)='' or p_body ~* v_bad
 then raise exception 'INVALID_REPORT_OR_BODY'; end if;
 if (select count(*) from jsonb_object_keys(p_report))<>8
 or exists(select 1 from jsonb_each(p_report) e where jsonb_typeof(e.value)<>'string' or e.key not in ('marker','lane','report_day','status','title','report_url','summary','limitations'))
 then raise exception 'INVALID_REPORT_FIELDS'; end if;
 v_marker:=p_report->>'marker'; v_lane:=p_report->>'lane'; v_status:=p_report->>'status';
 v_title:=p_report->>'title'; v_url:=p_report->>'report_url'; v_summary:=p_report->>'summary'; v_limitations:=p_report->>'limitations';
 if coalesce(v_marker,'') !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'
 or coalesce(v_lane,'') not in ('MACRO','AI16','CREATOR','INVESTIGATION','EVENTS')
 or coalesce(v_status,'') not in ('PARTIAL','RECOVERED','LIMITED','COMPLETE','UNAVAILABLE')
 or coalesce(p_report->>'report_day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or coalesce(v_url,'') !~ '^https://docs[.]google[.]com/document/d/[A-Za-z0-9_-]{10,150}/edit$'
 or coalesce(char_length(btrim(v_title)),0) not between 1 and 200 or char_length(v_title)>200
 or coalesce(char_length(btrim(v_summary)),0) not between 1 and 1200 or char_length(v_summary)>1200
 or coalesce(char_length(btrim(v_limitations)),0) not between 1 and 1200 or char_length(v_limitations)>1200
 then raise exception 'INVALID_REPORT_METADATA'; end if;
 v_day:=(p_report->>'report_day')::date;
 if v_day>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'FUTURE_REPORT_DAY'; end if;
 if (select count(*) from public.pareto_dashboard_snapshot where singleton and owner_id is not null)<>1 then raise exception 'OWNER_UNVERIFIED'; end if;
 select owner_id into v_owner from public.pareto_dashboard_snapshot where singleton;
 v_key:='report:'||v_marker;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('pareto-report:'||v_marker,0));
 select * into v_index from public.pareto_research_report_index where owner_id=v_owner and marker=v_marker for update;
 v_existing:=found;
 if v_existing and (v_index.lane,v_index.report_day,v_index.status,v_index.title,v_index.report_url,v_index.summary,v_index.limitations)
 is distinct from (v_lane,v_day,v_status,v_title,v_url,v_summary,v_limitations)
 then raise exception 'REPORT_POINTER_CONFLICT'; end if;
 v_payload:=jsonb_build_object('lane',v_lane,'marker',v_marker,'report_day',v_day,'status',v_status,'title',v_title,'summary',v_summary,'limitations',v_limitations,'review_candidates',coalesce(v_index.review_candidates,'[]'::jsonb));
 if v_payload::text ~* v_bad then raise exception 'UNSAFE_PUBLIC_PROJECTION'; end if;
 -- Reserve/lock the display key BEFORE the index trigger can upsert it.
 -- A concurrent direct-display recovery must never be silently overwritten.
 if exists(select 1 from public.pareto_research_report_index where marker=v_marker and owner_id<>v_owner)
 then raise exception 'REPORT_OWNER_CONFLICT'; end if;
 insert into public.pareto_research_display(key,payload,body) values(v_key,v_payload,p_body)
 on conflict(key) do nothing;
 v_display_exists:=not found;
 select * into v_display from public.pareto_research_display where key=v_key for update;
 if not found or v_display.payload is distinct from v_payload or (v_display.body is not null and v_display.body is distinct from p_body)
 then raise exception 'REPORT_DISPLAY_CONFLICT'; end if;
 if not v_existing then
  insert into public.pareto_research_report_index(owner_id,marker,lane,report_day,status,title,report_url,summary,limitations)
  values(v_owner,v_marker,v_lane,v_day,v_status,v_title,v_url,v_summary,v_limitations)
  on conflict(owner_id,marker) do nothing;
  if not found then raise exception 'CONCURRENT_REPORT_WRITE'; end if;
 end if;
 -- Repair only a missing body; preserve all existing content.
 update public.pareto_research_display set body=p_body,updated_at=now()
 where key=v_key and payload=v_payload and body is null;
 -- Exact postcondition; any mismatch rolls the whole transaction back.
 if not exists(select 1 from public.pareto_research_report_index i join public.pareto_dashboard_snapshot s on s.singleton and s.owner_id=i.owner_id
 where i.owner_id=v_owner and i.marker=v_marker and (i.lane,i.report_day,i.status,i.title,i.report_url,i.summary,i.limitations)
 is not distinct from (v_lane,v_day,v_status,v_title,v_url,v_summary,v_limitations))
 or not exists(select 1 from public.pareto_research_display d where d.key=v_key and d.payload=v_payload and d.body=p_body)
 then raise exception 'DELIVERY_READBACK_FAILED'; end if;
 v_result:=case when not v_existing then 'DELIVERED' when v_display_exists and v_display.body=p_body then 'ALREADY_DELIVERED' else 'RECOVERED' end;
 return jsonb_build_object('status',v_result,'marker',v_marker,'lane',v_lane,'report_day',v_day,'body_chars',char_length(p_body),'exact_pointer',true,'exact_body',true);
end $$;
revoke all on function public.pareto_deliver_research_report(jsonb,text) from public,anon,authenticated;
grant execute on function public.pareto_deliver_research_report(jsonb,text) to service_role;
commit;
