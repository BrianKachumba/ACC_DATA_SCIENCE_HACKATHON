-- 0009: plain-language explanations of law sections, written once by the AI and reused.
-- One row per section, language and explanation prompt version. Anyone signed in may read them
-- (the sections are public law); only server code writes them. Safe to run more than once.

create table if not exists kb_explanations (
  id uuid primary key default gen_random_uuid(),
  chunk_id uuid not null references kb_chunks(id) on delete cascade,
  lang text not null check (lang in ('en', 'sw')),
  prompt_version text not null,
  explanation text not null,
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (chunk_id, lang, prompt_version)
);

alter table kb_explanations enable row level security;
drop policy if exists kb_explanations_read on kb_explanations;
create policy kb_explanations_read on kb_explanations for select using (auth.uid() is not null);
-- No write policies: the server writes with the service role.
