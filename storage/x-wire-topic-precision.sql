-- Improve the narrow event filter. Do not rewrite historical timestamps or
-- operator notes. Reclassify only automated posts still in the hosted cache.
begin;
create or replace function pareto_research_private.xwire_topic(t text) returns text
language sql immutable strict set search_path='' as $$
 select case
  when t ~* '\m(oil|crude|brent|wti|opec|eia|refinery|hormuz|spr|oil tankers?|crude tankers?|tanker shipments?)\M' then 'ENERGY'
  when t ~* '\m(tariffs?|sanctions?|export controls?|hearings?|testimony|regulators?|fomc|fed decision|central bank|rate cuts?|rate hikes?)\M' then 'POLICY'
  when t ~* '\m(earnings|guidance|revenue|eps|profit warning)\M' then 'EARNINGS'
  when t ~* '\m(housing|home prices|households?|consumer spending|retail sales)\M' then 'GROWTH'
  when t ~* '\m(inflation|pce|cpi|ppi|prices paid)\M' then 'INFLATION'
  when t ~* '\m(yields?|treasur(y|ies)|bonds?|rates?|dxy|dollar|fx|sofr)\M' then 'RATES'
  when t ~* '\m(gdp|pmi|payrolls?|jobs?|unemployment|housing|households?|retail sales|consumer|spending|savings)\M' then 'GROWTH'
  when t ~* '\m(gold|spx|s&p|nasdaq|semiconductors?|breadth|equities|credit|margin debt|stocks?|risk appetite)\M' then 'RISK'
  else 'OTHER' end
$$;


with current_topics as (
 select p->>'id' id,p->>'url' url,pareto_research_private.xwire_topic(
   regexp_replace(p->>'text','https?://[^[:space:]]+','','gi')) topic
 from pareto_research_private.official_cache c, jsonb_array_elements(c.payload->'xHosted'->'posts') p
 where c.singleton and p->>'provider'='FxEmbed' and p->>'attribution'='THIRD_PARTY_ONLY'
)
update pareto_research_private.xwire_checkpoint c set topic=t.topic
from current_topics t where c.source='HOSTED_FX' and c.post_id=t.id and c.original_url=t.url and c.topic is distinct from t.topic;
commit;
