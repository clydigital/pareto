-- Checkpoint sanitized research before external archive I/O.
alter table pareto_research_private.delivery_jobs
 add column draft_metadata jsonb,
 add column draft_body text,
 add column draft_frozen_at timestamptz,
 add column archive_error_code text,
 add column archive_checked_at timestamptz,
 add constraint delivery_draft_shape check (
  (draft_metadata is null and draft_body is null and draft_frozen_at is null)
  or (draft_metadata is not null and draft_body is not null and draft_frozen_at is not null
      and octet_length(draft_metadata::text)<=12000 and char_length(draft_body) between 1 and 100000)),
 add constraint delivery_draft_matches_verified check (
  draft_metadata is null or frozen_report is null or
  ((frozen_report - 'report_url')=draft_metadata and frozen_body=draft_body)),
 add constraint delivery_archive_error_check check (archive_error_code is null or archive_error_code in
 ('ARCHIVE_QUOTA','ARCHIVE_PERMISSION','ARCHIVE_CONFLICT','ARCHIVE_WRITE_FAILED','ARCHIVE_READBACK_FAILED','ARCHIVE_CONNECTOR_UNAVAILABLE','ARCHIVE_MISSING','UNKNOWN'));

create function pareto_research_private.freeze_archive(p_metadata jsonb,p_body text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j pareto_research_private.delivery_jobs%rowtype; m text; d date; l text; header text;
 bad constant text := '([[:alnum:]._%+-]+@[[:alnum:].-]+[.][a-z]{2,}|docs[.]google[.]com|notion[.](so|com)|password|secret[_ -]?key|api[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))';
begin
 if p_metadata is null or jsonb_typeof(p_metadata)<>'object' or octet_length(p_metadata::text)>12000
 or p_body is null or btrim(p_body)='' or char_length(p_body)>100000 or p_body ~* bad or p_metadata::text ~* bad then raise exception 'INVALID_ARCHIVE_DRAFT'; end if;
 if (select count(*) from jsonb_object_keys(p_metadata))<>7 or exists(select 1 from jsonb_each(p_metadata) e where jsonb_typeof(e.value)<>'string' or e.key not in ('marker','lane','report_day','status','title','summary','limitations') or e.value#>>'{}' ~ E'[\r\n]') then raise exception 'INVALID_DRAFT_FIELDS'; end if;
 m:=p_metadata->>'marker'; l:=p_metadata->>'lane';
 if coalesce(m,'') !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'
 or coalesce(l,'') not in ('MACRO','AI16','CREATOR','INVESTIGATION','EVENTS')
 or coalesce(p_metadata->>'status','') not in ('PARTIAL','RECOVERED','LIMITED','COMPLETE','UNAVAILABLE')
 or coalesce(p_metadata->>'report_day','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
 or coalesce(char_length(btrim(p_metadata->>'title')),0) not between 1 and 200 or char_length(p_metadata->>'title')>200
 or coalesce(char_length(btrim(p_metadata->>'summary')),0) not between 1 and 1200 or char_length(p_metadata->>'summary')>1200
 or coalesce(char_length(btrim(p_metadata->>'limitations')),0) not between 1 and 1200 or char_length(p_metadata->>'limitations')>1200
 then raise exception 'INVALID_DRAFT_METADATA'; end if;
 d:=(p_metadata->>'report_day')::date;
 if d>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'FUTURE_REPORT_DAY'; end if;
 header:='MARKER: '||m||chr(10)||'LANE: '||l||chr(10)||'REPORT_DAY: '||d::text||chr(10)||'STATUS: '||(p_metadata->>'status')||chr(10)||'TITLE: '||(p_metadata->>'title')||chr(10)||'SUMMARY: '||(p_metadata->>'summary')||chr(10)||'LIMITATIONS: '||(p_metadata->>'limitations')||chr(10)||chr(10);
 if left(p_body,char_length(header))<>header or btrim(substring(p_body from char_length(header)+1))='' then raise exception 'DRAFT_HEADER_MISMATCH'; end if;
 perform pareto_research_private.expect_delivery(m,l,d,null);
 select * into strict j from pareto_research_private.delivery_jobs where marker=m for update;
 if j.draft_metadata is not null and (j.draft_metadata,j.draft_body) is distinct from (p_metadata,p_body) then raise exception 'DRAFT_CONFLICT'; end if;
 if j.frozen_report is not null and (j.frozen_report - 'report_url',j.frozen_body) is distinct from (p_metadata,p_body) then raise exception 'DRAFT_DELIVERY_CONFLICT'; end if;
 if j.draft_metadata is null then
  update pareto_research_private.delivery_jobs set draft_metadata=p_metadata,draft_body=p_body,draft_frozen_at=now(),updated_at=now() where marker=m;
 end if;
 return jsonb_build_object('marker',m,'state',j.state,'draft_frozen',true,'body_chars',char_length(p_body));
end $$;

create function pareto_research_private.record_archive_blocker(p_marker text,p_code text)
returns text language plpgsql security invoker set search_path='' as $$
declare s text;
begin
 if p_code is null or p_code not in ('ARCHIVE_QUOTA','ARCHIVE_PERMISSION','ARCHIVE_CONFLICT','ARCHIVE_WRITE_FAILED','ARCHIVE_READBACK_FAILED','ARCHIVE_CONNECTOR_UNAVAILABLE','ARCHIVE_MISSING','UNKNOWN') then raise exception 'INVALID_ARCHIVE_ERROR_CODE'; end if;
 update pareto_research_private.delivery_jobs set archive_error_code=p_code,archive_checked_at=now(),updated_at=now()
 where marker=p_marker and state in ('EXPECTED','BLOCKED') and frozen_report is null returning state into s;
 return coalesce(s,'NOT_APPLIED');
end $$;
revoke all on function pareto_research_private.freeze_archive(jsonb,text),pareto_research_private.record_archive_blocker(text,text) from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.freeze_archive(jsonb,text),pareto_research_private.record_archive_blocker(text,text) to service_role;