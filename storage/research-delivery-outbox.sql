-- Private durable research delivery outbox; canonical RPC remains the only writer.
create table pareto_research_private.delivery_jobs (
 marker text primary key check (marker ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$'),
 lane text not null check (lane in ('MACRO','AI16','CREATOR','INVESTIGATION','EVENTS')),
 report_day date not null,
 state text not null default 'EXPECTED' check (state in ('EXPECTED','READY','RETRY','BLOCKED','DELIVERED')),
 frozen_report jsonb, frozen_body text,
 attempts integer not null default 0 check (attempts between 0 and 4),
 next_attempt_at timestamptz, last_attempt_at timestamptz, due_at timestamptz,
 error_code text, receipt jsonb, delivered_at timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check ((frozen_report is null) = (frozen_body is null)),
 check (state not in ('READY','RETRY','DELIVERED') or frozen_report is not null),
 check (state <> 'DELIVERED' or (receipt is not null and delivered_at is not null)),
 check (frozen_report is null or (octet_length(frozen_report::text)<=12000 and char_length(frozen_body) between 1 and 100000))
);
alter table pareto_research_private.delivery_jobs enable row level security;
revoke all on pareto_research_private.delivery_jobs from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert,update on pareto_research_private.delivery_jobs to service_role;
create index delivery_jobs_pending_idx on pareto_research_private.delivery_jobs(next_attempt_at,created_at) where state in ('READY','RETRY');

create function pareto_research_private.expect_delivery(p_marker text,p_lane text,p_day date,p_due timestamptz default null)
returns text language plpgsql security invoker set search_path='' as $$
declare j pareto_research_private.delivery_jobs%rowtype;
begin
 insert into pareto_research_private.delivery_jobs(marker,lane,report_day,due_at)
 values(p_marker,p_lane,p_day,p_due) on conflict(marker) do nothing;
 select * into strict j from pareto_research_private.delivery_jobs where marker=p_marker for update;
 if (j.lane,j.report_day) is distinct from (p_lane,p_day) then raise exception 'EXPECTATION_CONFLICT'; end if;
 return j.state;
end $$;
create function pareto_research_private.enqueue_delivery(p_report jsonb,p_body text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j pareto_research_private.delivery_jobs%rowtype; m text; l text; d date;
begin
 if p_report is null or jsonb_typeof(p_report)<>'object' or octet_length(p_report::text)>12000 or p_body is null or btrim(p_body)='' or char_length(p_body)>100000 then raise exception 'INVALID_ENQUEUE'; end if;
 if (select count(*) from jsonb_object_keys(p_report))<>8 or exists(select 1 from jsonb_each(p_report) e where jsonb_typeof(e.value)<>'string' or e.key not in ('marker','lane','report_day','status','title','report_url','summary','limitations')) then raise exception 'INVALID_ENQUEUE_FIELDS'; end if;
 m:=p_report->>'marker'; l:=p_report->>'lane'; d:=(p_report->>'report_day')::date;
 if d>(now() at time zone 'Asia/Kuala_Lumpur')::date then raise exception 'FUTURE_REPORT_DAY'; end if;
 perform pareto_research_private.expect_delivery(m,l,d,null);
 select * into strict j from pareto_research_private.delivery_jobs where marker=m for update;
 if j.frozen_report is not null then
  if (j.frozen_report,j.frozen_body) is distinct from (p_report,p_body) then raise exception 'FROZEN_DELIVERY_CONFLICT'; end if;
  return jsonb_build_object('marker',m,'state',j.state,'attempts',j.attempts,'receipt',j.receipt);
 end if;
 update pareto_research_private.delivery_jobs set frozen_report=p_report,frozen_body=p_body,state='READY',next_attempt_at=now(),error_code=null,updated_at=now() where marker=m;
 return jsonb_build_object('marker',m,'state','READY','attempts',0);
end $$;
create function pareto_research_private.drain_deliveries(p_limit integer default 5)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare j pareto_research_private.delivery_jobs%rowtype; r jsonb; results jsonb:='[]'; code text; msg text; err text; retryable boolean;
begin
 if p_limit is null or p_limit not between 1 and 5 then raise exception 'INVALID_BATCH_LIMIT'; end if;
 for j in select * from pareto_research_private.delivery_jobs where state in ('READY','RETRY') and next_attempt_at<=now() and attempts<4 order by next_attempt_at,created_at,marker limit p_limit for update skip locked loop
  begin
   r:=public.pareto_deliver_research_report(j.frozen_report,j.frozen_body);
   if r->>'status' not in ('DELIVERED','ALREADY_DELIVERED','RECOVERED') or r->>'marker' is distinct from j.marker or r->>'lane' is distinct from j.lane or r->>'report_day' is distinct from j.report_day::text or r->>'exact_pointer' is distinct from 'true' or r->>'exact_body' is distinct from 'true' or (r->>'body_chars')::integer is distinct from char_length(j.frozen_body) then raise exception 'INVALID_RECEIPT'; end if;
   update pareto_research_private.delivery_jobs set state='DELIVERED',attempts=attempts+1,last_attempt_at=now(),delivered_at=now(),next_attempt_at=null,error_code=null,receipt=r,updated_at=now() where marker=j.marker;
   results:=results||jsonb_build_array(jsonb_build_object('marker',j.marker,'state','DELIVERED','receipt',r));
  exception when others then
   get stacked diagnostics code=returned_sqlstate,msg=message_text;
   retryable:=(code in ('40001','40P01','55P03') or left(code,2)='08') and j.attempts<3;
   err:=case when msg in ('INVALID_REPORT_OR_BODY','INVALID_REPORT_FIELDS','INVALID_REPORT_METADATA','FUTURE_REPORT_DAY','OWNER_UNVERIFIED','REPORT_POINTER_CONFLICT','UNSAFE_PUBLIC_PROJECTION','REPORT_OWNER_CONFLICT','REPORT_DISPLAY_CONFLICT','CONCURRENT_REPORT_WRITE','DELIVERY_READBACK_FAILED','INVALID_RECEIPT') then msg else code end;
   update pareto_research_private.delivery_jobs set state=case when retryable then 'RETRY' else 'BLOCKED' end,attempts=attempts+1,last_attempt_at=now(),next_attempt_at=case when retryable then now()+make_interval(mins=>5*(2^j.attempts)::integer) else null end,error_code=err,updated_at=now() where marker=j.marker;
   results:=results||jsonb_build_array(jsonb_build_object('marker',j.marker,'state',case when retryable then 'RETRY' else 'BLOCKED' end,'error_code',err));
  end;
 end loop;
 return results;
end $$;
revoke all on function pareto_research_private.expect_delivery(text,text,date,timestamptz),pareto_research_private.enqueue_delivery(jsonb,text),pareto_research_private.drain_deliveries(integer) from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant execute on function pareto_research_private.expect_delivery(text,text,date,timestamptz),pareto_research_private.enqueue_delivery(jsonb,text),pareto_research_private.drain_deliveries(integer) to service_role;
