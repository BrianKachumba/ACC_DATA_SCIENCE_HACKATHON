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
