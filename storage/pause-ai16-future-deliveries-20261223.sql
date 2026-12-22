-- AI16 paused after completed Dec 22 slot; preserve historical obligations.
CREATE OR REPLACE FUNCTION pareto_research_private.expected_delivery_plan(p_from date, p_through date)
 RETURNS TABLE(marker text, lane text, report_day date, scheduled_for timestamp with time zone, due_at timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select s.prefix||'-'||to_char(d.day,'YYYYMMDD')||'-'||to_char(d.day+s.local_time,'HH24MI'),s.lane,d.day,
 (d.day+s.local_time) at time zone 'Asia/Kuala_Lumpur',
 ((d.day+s.local_time) at time zone 'Asia/Kuala_Lumpur')+interval '90 minutes'
 from pareto_research_private.delivery_schedule_contract s
 cross join lateral (select p_from+g as day from generate_series(0,least(8,p_through-p_from)) g where p_from is not null and p_through is not null and p_through>=p_from and p_through-p_from<=8) d
 where s.enabled and d.day>=s.effective_from and extract(isodow from d.day)::smallint=any(s.iso_days)
 and not (s.lane='AI16' and d.day>=date '2026-12-23')
 order by 4,1
$function$;
