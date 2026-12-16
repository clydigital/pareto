create table pareto_research_private.automation_prompt_archive (
 automation_id text not null,
 prompt_hash text not null,
 prompt_text text not null,
 captured_at timestamptz not null default now(),
 primary key(automation_id,prompt_hash),
 check(prompt_hash=md5(prompt_text))
);
alter table pareto_research_private.automation_prompt_archive enable row level security;
revoke all on pareto_research_private.automation_prompt_archive from public,anon,authenticated,pareto_research_reader,pareto_research_worker;
grant select,insert on pareto_research_private.automation_prompt_archive to service_role;