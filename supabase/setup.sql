-- HakiLens: complete database setup in ONE file.
-- Paste the whole file into Supabase > SQL Editor > New query and click Run once, on a fresh project.
-- It is supabase/migrations/0001 to 0005 joined together, in order.

-- ===== 0001_schema.sql =====
-- HakiLens schema (Spec Section 7). Run in order in the Supabase SQL editor or with `supabase db push`.
-- Every table: UUID primary key, created_at, updated_at, Row Level Security ON.

-- Supabase keeps extensions in the "extensions" schema; put it on the search path so
-- the vector type and its operators resolve wherever pgvector was installed.
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
set search_path = public, extensions;

-- ---------- Enums ----------
create type app_role as enum ('complainant', 'officer', 'supervisor', 'admin');
create type case_stage as enum ('S1', 'S2', 'S3', 'S4', 'S5', 'S6');
create type case_status as enum ('draft', 'active', 'closed');
create type milestone_kind as enum ('event', 'advocate_advice', 'decision', 'document', 'payment', 'other');
create type milestone_source as enum ('text', 'audio');
create type analysis_type as enum ('advice_check', 'next_steps', 'questions');
create type confidence_level as enum ('high', 'medium', 'low');
create type chat_role as enum ('user', 'assistant');
create type complaint_status as enum (
  'draft', 'submitted', 'under_review', 'info_requested',
  'advocate_notified', 'resolved', 'referred', 'closed'
);
create type complaint_event_type as enum (
  'status_change', 'note', 'assignment', 'info_request', 'ai_override',
  'advocate_response', 'complainant_reply'
);
create type urgency_level as enum ('low', 'medium', 'high');
create type kb_doc_type as enum ('statute', 'rules', 'code', 'case', 'guide');
create type kb_status as enum ('current', 'repealed');

-- ---------- updated_at helper ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- Tables ----------
create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role app_role not null default 'complainant',
  full_name text,
  phone text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'sw')),
  consent_version text,
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table cases (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  case_type text not null,
  court_or_forum text,
  county text,
  stage case_stage not null,
  advocate_name text,
  advocate_lsk_number text,
  status case_status not null default 'draft',
  confirmed_summary_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table case_intake (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  raw_description text not null,
  stage_selected case_stage not null,
  language text not null default 'en' check (language in ('en', 'sw')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table case_summaries (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  ai_draft_json jsonb not null,
  user_edited_text jsonb,
  confirmed boolean not null default false,
  confirmed_at timestamptz,
  model_used text,
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table cases add constraint cases_confirmed_summary_fk
  foreign key (confirmed_summary_id) references case_summaries(id) on delete set null;

create table stage_form_answers (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  stage case_stage not null,
  answers_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (case_id, stage)
);

create table milestones (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  occurred_on date not null,
  kind milestone_kind not null,
  source milestone_source not null default 'text',
  raw_text text not null,
  transcript_confirmed boolean not null default true,
  advocate_advice_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table analyses (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  milestone_id uuid references milestones(id) on delete set null,
  type analysis_type not null,
  output_json jsonb not null,
  citations_json jsonb not null default '[]'::jsonb,
  confidence confidence_level not null,
  missing_facts_json jsonb not null default '[]'::jsonb,
  model_used text,
  helpful boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table chat_messages (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  role chat_role not null,
  content text not null,
  citations_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table evidence_files (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  milestone_id uuid references milestones(id) on delete set null,
  storage_path text not null,
  file_type text not null,
  size_bytes int not null,
  uploaded_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create sequence complaint_ref_seq;

create table complaints (
  id uuid primary key default gen_random_uuid(),
  case_id uuid not null references cases(id) on delete cascade,
  complainant_id uuid not null references profiles(id) on delete cascade,
  reference_number text unique,
  category text,
  structured_json jsonb not null,
  status complaint_status not null default 'draft',
  submitted_at timestamptz,
  assigned_officer_id uuid references profiles(id) on delete set null,
  due_date date,
  shared_milestone_ids uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table complaint_events (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  event_type complaint_event_type not null,
  payload_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table triage_results (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  suggested_category text not null,
  completeness_score int not null check (completeness_score between 0 and 100),
  urgency urgency_level not null,
  urgency_reason text,
  missing_items_json jsonb not null default '[]'::jsonb,
  relevant_provisions_json jsonb not null default '[]'::jsonb,
  citations_json jsonb not null default '[]'::jsonb,
  rationale text not null,
  officer_overrode boolean not null default false,
  model_used text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table kb_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_name text not null,
  source_url text,
  doc_type kb_doc_type not null,
  jurisdiction text not null default 'Kenya',
  effective_date date,
  status kb_status not null default 'current',
  licence_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (title)
);

create table kb_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references kb_documents(id) on delete cascade,
  section_label text not null,
  content text not null,
  embedding vector(1536),
  tsv tsvector generated always as (to_tsvector('english', coalesce(section_label, '') || ' ' || content)) stored,
  metadata_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kb_chunks_tsv_idx on kb_chunks using gin (tsv);
create index kb_chunks_embedding_idx on kb_chunks using hnsw (embedding vector_cosine_ops);

create table ai_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  feature text not null,
  model text,
  prompt_version text,
  input_hash text,
  output_json jsonb,
  latency_ms int,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index ai_logs_user_time_idx on ai_logs (user_id, created_at desc);

create table audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id) on delete set null,
  action text not null,
  object_type text not null,
  object_id uuid,
  ip_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Helpful indexes
create index on cases (owner_id);
create index on milestones (case_id, occurred_on desc);
create index on analyses (case_id);
create index on chat_messages (case_id, created_at);
create index on complaints (status, due_date);
create index on complaints (assigned_officer_id);
create index on complaint_events (complaint_id, created_at);
create index on triage_results (complaint_id, created_at desc);

-- updated_at triggers on every table
do $$
declare t text;
begin
  foreach t in array array['profiles','cases','case_intake','case_summaries','stage_form_answers',
    'milestones','analyses','chat_messages','evidence_files','complaints','complaint_events',
    'triage_results','kb_documents','kb_chunks','ai_logs','audit_log']
  loop
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
end $$;

-- ---------- Reference number on submission (ACC-2026-000123) ----------
create or replace function set_complaint_reference() returns trigger language plpgsql as $$
begin
  if new.status <> 'draft' and new.reference_number is null then
    new.reference_number := 'ACC-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('complaint_ref_seq')::text, 6, '0');
    new.submitted_at := coalesce(new.submitted_at, now());
  end if;
  return new;
end $$;
create trigger complaints_reference before insert or update on complaints
  for each row execute function set_complaint_reference();

-- ---------- New auth user -> profile (always complainant; staff roles set by admin) ----------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, phone, preferred_language, consent_version, consent_at)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    nullif(new.raw_user_meta_data->>'phone', ''),
    coalesce(nullif(new.raw_user_meta_data->>'preferred_language', ''), 'en'),
    new.raw_user_meta_data->>'consent_version',
    case when new.raw_user_meta_data ? 'consent_version' then now() else null end
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- ===== 0002_rls.sql =====
-- Row Level Security (Spec Sections 3, 7, 13). Enforced in the database, not only the UI.

-- ---------- Role helpers (security definer so they can read profiles under RLS) ----------
create or replace function public.my_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('officer', 'supervisor') from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'supervisor' from profiles where id = auth.uid()), false)
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from profiles where id = auth.uid()), false)
$$;

create or replace function public.owns_case(p_case uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from cases where id = p_case and owner_id = auth.uid())
$$;

-- A milestone is visible to staff only if a filed (non-draft) complaint lists it as shared.
create or replace function public.milestone_shared_with_staff(p_milestone uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from complaints c
    where c.status <> 'draft' and p_milestone = any (c.shared_milestone_ids)
  )
$$;

-- Prevent users promoting themselves: only admins (or the service role) may change role.
create or replace function public.guard_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only an admin can change roles';
  end if;
  return new;
end $$;
create trigger profiles_guard_role before update on profiles
  for each row execute function public.guard_profile_role();

-- ---------- Enable RLS everywhere ----------
alter table profiles enable row level security;
alter table cases enable row level security;
alter table case_intake enable row level security;
alter table case_summaries enable row level security;
alter table stage_form_answers enable row level security;
alter table milestones enable row level security;
alter table analyses enable row level security;
alter table chat_messages enable row level security;
alter table evidence_files enable row level security;
alter table complaints enable row level security;
alter table complaint_events enable row level security;
alter table triage_results enable row level security;
alter table kb_documents enable row level security;
alter table kb_chunks enable row level security;
alter table ai_logs enable row level security;
alter table audit_log enable row level security;

-- ---------- profiles ----------
create policy profiles_self_read on profiles for select using (id = auth.uid());
create policy profiles_self_update on profiles for update using (id = auth.uid()) with check (id = auth.uid());
-- Staff can see other staff (for assignment lists). Admin sees all.
create policy profiles_staff_read_staff on profiles for select
  using (public.is_staff() and role in ('officer', 'supervisor'));
create policy profiles_admin_all on profiles for all using (public.is_admin()) with check (public.is_admin());

-- ---------- complainant-only case tables (owner only; staff and admin have NO access) ----------
create policy cases_owner on cases for all
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy intake_owner on case_intake for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy summaries_owner on case_summaries for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy stage_answers_owner on stage_form_answers for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy analyses_owner on analyses for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy chat_owner on chat_messages for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));

-- ---------- milestones: owner, plus staff read for shared items only ----------
create policy milestones_owner on milestones for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy milestones_staff_shared on milestones for select
  using (public.is_staff() and public.milestone_shared_with_staff(id));

-- ---------- evidence_files: owner, plus staff read when attached to a shared milestone ----------
create policy evidence_owner on evidence_files for all
  using (public.owns_case(case_id)) with check (public.owns_case(case_id));
create policy evidence_staff_shared on evidence_files for select
  using (public.is_staff() and milestone_id is not null and public.milestone_shared_with_staff(milestone_id));

-- ---------- complaints ----------
create policy complaints_owner_read on complaints for select using (complainant_id = auth.uid());
create policy complaints_owner_insert on complaints for insert
  with check (complainant_id = auth.uid() and public.owns_case(case_id) and status in ('draft', 'submitted'));
-- The complainant may edit only while the complaint is a draft (and may move it to submitted).
create policy complaints_owner_update_draft on complaints for update
  using (complainant_id = auth.uid() and status = 'draft')
  with check (complainant_id = auth.uid() and status in ('draft', 'submitted'));
create policy complaints_owner_delete_draft on complaints for delete
  using (complainant_id = auth.uid() and status = 'draft');
create policy complaints_staff_read on complaints for select using (public.is_staff() and status <> 'draft');
create policy complaints_staff_update on complaints for update
  using (public.is_staff() and status <> 'draft') with check (public.is_staff() and status <> 'draft');

-- ---------- complaint_events ----------
create policy events_staff_read on complaint_events for select
  using (public.is_staff() and exists (select 1 from complaints c where c.id = complaint_id and c.status <> 'draft'));
create policy events_staff_insert on complaint_events for insert
  with check (public.is_staff() and actor_id = auth.uid());
-- Complainants see status changes, information requests and their own replies, never private notes or overrides.
create policy events_owner_read on complaint_events for select
  using (event_type in ('status_change', 'info_request', 'complainant_reply')
         and exists (select 1 from complaints c where c.id = complaint_id and c.complainant_id = auth.uid()));

-- ---------- triage_results: staff only (never shown to complainant or advocate) ----------
create policy triage_staff_read on triage_results for select using (public.is_staff());
create policy triage_staff_update on triage_results for update using (public.is_staff()) with check (public.is_staff());

-- ---------- knowledge base: any signed-in user reads; only admins write ----------
create policy kb_docs_read on kb_documents for select using (auth.uid() is not null);
create policy kb_docs_admin on kb_documents for all using (public.is_admin()) with check (public.is_admin());
create policy kb_chunks_read on kb_chunks for select using (auth.uid() is not null);
create policy kb_chunks_admin on kb_chunks for all using (public.is_admin()) with check (public.is_admin());

-- ---------- logs: written by the server with the service role; read by admin / supervisor ----------
create policy ai_logs_admin_read on ai_logs for select using (public.is_admin());
create policy audit_read on audit_log for select using (public.is_supervisor() or public.is_admin());

-- ---------- Storage: private evidence bucket, files stored under <case_id>/... ----------
insert into storage.buckets (id, name, public) values ('evidence', 'evidence', false)
  on conflict (id) do nothing;
create policy evidence_owner_rw on storage.objects for all
  using (bucket_id = 'evidence' and public.owns_case(((storage.foldername(name))[1])::uuid))
  with check (bucket_id = 'evidence' and public.owns_case(((storage.foldername(name))[1])::uuid));

-- Shared milestones must belong to the complaint's own case (stops a user exposing
-- someone else's milestone to staff by listing its id).
create or replace function public.guard_shared_milestones() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (
    select 1 from unnest(new.shared_milestone_ids) mid
    where not exists (select 1 from milestones m where m.id = mid and m.case_id = new.case_id)
  ) then
    raise exception 'Shared milestones must belong to this case';
  end if;
  return new;
end $$;
create trigger complaints_guard_shared before insert or update of shared_milestone_ids, case_id on complaints
  for each row execute function public.guard_shared_milestones();

-- ===== 0003_search.sql =====
-- Hybrid retrieval (Spec Section 10.2): vector top 20 + full-text top 20, merged with
-- reciprocal rank fusion, current documents only. Returns the best vector similarity
-- so the app can apply the "no source found" threshold.

set search_path = public, extensions;

create or replace function public.match_kb_chunks(
  query_embedding vector(1536),
  query_text text,
  match_count int default 6,
  rrf_k int default 60
)
returns table (
  id uuid,
  document_id uuid,
  document_title text,
  source_url text,
  section_label text,
  content text,
  similarity float,
  rrf_score float
)
language sql stable security definer set search_path = public, extensions as $$
  with current_chunks as (
    select c.* from kb_chunks c
    join kb_documents d on d.id = c.document_id
    where d.status = 'current'
  ),
  vec as (
    select id, 1 - (embedding <=> query_embedding) as similarity,
           row_number() over (order by embedding <=> query_embedding) as rnk
    from current_chunks
    where embedding is not null
    order by embedding <=> query_embedding
    limit 20
  ),
  fts as (
    select id, row_number() over (order by ts_rank_cd(tsv, q) desc) as rnk
    from current_chunks, websearch_to_tsquery('english', query_text) q
    where tsv @@ q
    order by ts_rank_cd(tsv, q) desc
    limit 20
  ),
  fused as (
    select coalesce(v.id, f.id) as id,
           coalesce(1.0 / (rrf_k + v.rnk), 0) + coalesce(1.0 / (rrf_k + f.rnk), 0) as rrf_score,
           v.similarity
    from vec v full outer join fts f on v.id = f.id
  )
  select c.id, c.document_id, d.title, d.source_url, c.section_label, c.content,
         coalesce(fu.similarity, 1 - (c.embedding <=> query_embedding)) as similarity,
         fu.rrf_score
  from fused fu
  join kb_chunks c on c.id = fu.id
  join kb_documents d on d.id = c.document_id
  order by fu.rrf_score desc
  limit match_count
$$;

grant execute on function public.match_kb_chunks(vector, text, int, int) to authenticated, service_role;

-- ===== 0004_similar_complaints.sql =====
-- Similar-complaint detection for ACC staff (data science feature).
-- Each submitted complaint gets an embedding of its WORDING ONLY (category, issues, chronology,
-- outcome; no names or contact details). Staff see the nearest complaints by meaning and any
-- complaints naming the same advocate (LSK number). These are complaints received, not findings.

-- pgvector lives in the "extensions" schema on Supabase.
set search_path = public, extensions;

alter table complaints add column if not exists embedding vector(1536);
create index if not exists complaints_embedding_idx on complaints using hnsw (embedding vector_cosine_ops);

create or replace function public.similar_complaints(p_complaint uuid, p_limit int default 5)
returns table (
  id uuid,
  reference_number text,
  category text,
  status complaint_status,
  submitted_at timestamptz,
  similarity float,
  same_advocate boolean
)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_emb vector(1536);
  v_lsk text;
begin
  if not public.is_staff() then
    raise exception 'Only ACC staff can compare complaints';
  end if;
  select c.embedding, nullif(lower(trim(c.structured_json->'advocate_details'->>'lsk_number')), '')
    into v_emb, v_lsk
    from complaints c where c.id = p_complaint and c.status <> 'draft';

  return query
  with others as (
    select o.id, o.reference_number, o.category, o.status, o.submitted_at,
           case when v_emb is not null and o.embedding is not null then 1 - (o.embedding <=> v_emb) end as sim,
           (v_lsk is not null and nullif(lower(trim(o.structured_json->'advocate_details'->>'lsk_number')), '') = v_lsk) as same_adv
    from complaints o
    where o.id <> p_complaint and o.status <> 'draft'
  ),
  by_meaning as (
    select * from others where sim is not null order by sim desc limit p_limit
  ),
  by_advocate as (
    select * from others where same_adv
  )
  select u.id, u.reference_number, u.category, u.status, u.submitted_at, u.sim, u.same_adv
  from (select * from by_meaning union select * from by_advocate) u
  order by u.same_adv desc, u.sim desc nulls last
  limit p_limit + 10;
end $$;

revoke all on function public.similar_complaints(uuid, int) from public;
grant execute on function public.similar_complaints(uuid, int) to authenticated, service_role;

-- ===== 0005_assisted_mode.sql =====
-- Huduma Centre assisted mode: a desk officer fills in a case with the person present.
-- Stores who helped, where, and that the privacy and not-legal-advice statements were read aloud.
alter table cases add column if not exists assisted_json jsonb;
comment on column cases.assisted_json is
  'Assisted intake: {"centre": text, "desk_officer": text, "read_aloud_consent": true, "at": timestamptz}. Null when self-service.';

