begin;
-- New bounded research-only keys, existing RLS and grants unchanged.
alter table public.pareto_research_display drop constraint pareto_research_display_key_check,
add constraint pareto_research_display_key_check check(key ~ '^(context|thesis|edition|power-stack|creator-recovered|report:[A-Za-z0-9][A-Za-z0-9_-]{0,99})$');
commit;
