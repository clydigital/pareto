-- Optional bounded review candidates on an already owner-protected report.
-- Existing rows and pointer-only writers remain valid. No change to grants or RLS.
begin;
alter table public.pareto_research_report_index
 add column review_candidates jsonb not null default '[]'::jsonb
 check (case when jsonb_typeof(review_candidates)='array'
 then jsonb_array_length(review_candidates)<=8 and octet_length(review_candidates::text)<=24000
 else false end);
commit;
