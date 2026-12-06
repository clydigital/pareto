begin;
alter table public.pareto_research_display drop constraint pareto_research_display_key_check,
add constraint pareto_research_display_key_check check(key ~ '^(context|thesis|edition|power-stack|creator-recovered|creator-video:[A-Za-z0-9_-]{11}|report:[A-Za-z0-9][A-Za-z0-9_-]{0,99})$');
alter table public.pareto_research_display add constraint pareto_creator_video_envelope_check check(
 case when key like 'creator-video:%' then
  body is null and octet_length(payload::text)<=24000
  and jsonb_typeof(payload->'record')='object' and jsonb_typeof(payload->'dossier')='object'
  and coalesce(payload#>>'{record,id}','')='bb-youtube-'||substring(key from 15)
  and coalesce(payload#>>'{record,url}','')='https://www.youtube.com/watch?v='||substring(key from 15)
  and coalesce(payload#>>'{dossier,video_id}','')=substring(key from 15)
  and coalesce(payload#>>'{record,publisher}','') in ('StockedUp','Wall Street Truth Bombs','FXEvolution','TraderNick','MeetKevin','ClearValueTax')
  and payload#>>'{record,publisher}'=payload#>>'{dossier,publisher}'
  and coalesce(payload#>>'{record,transcriptStatus}','')='PARTIAL' and coalesce(payload#>>'{record,summaryBasis}','')='TRANSCRIPT'
  and coalesce(payload->>'sourceReportMarker','') ~ '^CMI-[A-Za-z0-9_-]{1,90}$'
  and coalesce(payload->>'reviewedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
  and pg_input_is_valid(payload->>'reviewedAt','timestamp with time zone')
  and payload::text !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+[.][a-z]{2,}|docs[.]google[.]com|notion[.](so|com)|password|secret[_ -]?key|api[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))'
 else true end
);
create view public.pareto_creator_review_cards with (security_invoker=true) as
with ranked as (
 select p.key,p.payload,p.updated_at,row_number() over(partition by p.payload#>>'{record,publisher}' order by p.payload#>>'{record,publishedAt}' desc,p.key) rn
 from public.pareto_research_display p
 join public.pareto_research_display r on r.key='report:'||(p.payload->>'sourceReportMarker') and r.payload->>'lane'='CREATOR' and r.body is not null
 where p.key like 'creator-video:%'
)
select key,payload,updated_at from ranked where rn<=25;
revoke all on public.pareto_creator_review_cards from public,anon,authenticated,service_role;
grant select on public.pareto_creator_review_cards to anon,authenticated,service_role;
commit;