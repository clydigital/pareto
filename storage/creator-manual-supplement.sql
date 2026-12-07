-- Narrow supplemental reviewed-card admission only. Scheduled roster, RLS, raw transcript and public evidence guards unchanged.
begin;
alter table public.pareto_research_display drop constraint pareto_creator_video_envelope_check;
alter table public.pareto_research_display add constraint pareto_creator_video_envelope_check check(
 case when key like 'creator-video:%' then
  body is null and octet_length(payload::text)<=24000
  and jsonb_typeof(payload->'record')='object' and jsonb_typeof(payload->'dossier')='object'
  and coalesce(payload#>>'{record,id}','')='bb-youtube-'||substring(key from 15)
  and coalesce(payload#>>'{record,url}','')='https://www.youtube.com/watch?v='||substring(key from 15)
  and coalesce(payload#>>'{dossier,video_id}','')=substring(key from 15)
  and coalesce(payload#>>'{record,publisher}','') in ('StockedUp','Wall Street Truth Bombs','FXEvolution','TraderNick','MeetKevin','ClearValueTax','Traders Reality')
  and (payload#>>'{record,publisher}'<>'Traders Reality' or coalesce(payload->>'sourceReportMarker','') ~ '^CMI-[A-Za-z0-9_-]*-MANUAL-[A-Za-z0-9_-]+
  and payload#>>'{record,publisher}'=payload#>>'{dossier,publisher}'
  and coalesce(payload#>>'{record,transcriptStatus}','')='PARTIAL' and coalesce(payload#>>'{record,summaryBasis}','')='TRANSCRIPT'
  and coalesce(payload->>'sourceReportMarker','') ~ '^CMI-[A-Za-z0-9_-]{1,90}$'
  and coalesce(payload->>'reviewedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
  and pg_input_is_valid(payload->>'reviewedAt','timestamp with time zone')
  and payload::text !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+[.][a-z]{2,}|docs[.]google[.]com|notion[.](so|com)|password|secret[_ -]?key|api[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))'
 else true end
);)
  and payload#>>'{record,publisher}'=payload#>>'{dossier,publisher}'
  and coalesce(payload#>>'{record,transcriptStatus}','')='PARTIAL' and coalesce(payload#>>'{record,summaryBasis}','')='TRANSCRIPT'
  and coalesce(payload->>'sourceReportMarker','') ~ '^CMI-[A-Za-z0-9_-]{1,90}$'
  and coalesce(payload->>'reviewedAt','') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{3})?Z$'
  and pg_input_is_valid(payload->>'reviewedAt','timestamp with time zone')
  and payload::text !~* '([[:alnum:]._%+-]+@[[:alnum:].-]+[.][a-z]{2,}|docs[.]google[.]com|notion[.](so|com)|password|secret[_ -]?key|api[_ -]?key|my (portfolio|account|holding|position)|our (portfolio|account|holding|position))'
 else true end
);
commit;
