-- HakiLens: complete database setup in ONE file.
-- Paste the whole file into Supabase > SQL Editor > New query and click Run once, on a fresh project.
-- It is supabase/migrations/0001 to 0015 joined together, in order.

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

-- ===== 0006_access_rules_and_intake.sql =====
-- 0006: database access fixes from the pre-final security review, plus officer intake.
--
-- Access fixes (enforced in the database, not only in the API routes, because the anon key
-- is public in the browser and anyone signed in can call Supabase directly):
--   1. Complainants can no longer set due_date, assigned_officer_id, embedding or any intake
--      field, and can only INSERT drafts (submission goes through the draft -> submitted update).
--   2. ACC staff may change only status, category, assignment and (supervisors) due date on a
--      filed complaint. The complainant's words (structured_json), the shared timeline entries,
--      the reference number and the dates are read-only for staff.
--   3. The status workflow (lib/workflow/status.ts) is checked here too, including who may make
--      each move. tests/unit/db-guards.test.ts keeps the two tables in step.
--   4. The due date is always set by the database from the date the complaint was RECEIVED.
--
-- Officer intake: ACC officers turn emails, letters, walk-ins and phone calls into complaints.
-- Those complaints have no HakiLens case or complainant account (decision for January 2027);
-- the complainant's contact details are kept in complainant_contact, typed by the officer, and
-- the original text is kept in intake_sources, readable by ACC staff only.
--
-- Service-role writes (role service_role, or auth.uid() is null) are trusted: they come from server code that has
-- already checked the caller (for example the complainant reply route moving info_requested
-- back to under_review).

set search_path = public, extensions;

-- ---------- Settings that must match config/acc.json ----------
-- Keep in step with config/acc.json "complaintDueDays" (a unit test checks this).
create or replace function public.acc_due_days() returns int
language sql immutable as $$ select 30 $$;

-- Dates are counted in Kenyan time, so a complaint received at 01:00 EAT counts as that day.
create or replace function public.acc_due_date(p_received timestamptz) returns date
language sql stable as $$
  select ((coalesce(p_received, now()) at time zone 'Africa/Nairobi')::date + public.acc_due_days())
$$;

-- ---------- Intake columns on complaints ----------
do $$ begin
  create type intake_channel as enum ('portal', 'email', 'letter', 'walk_in', 'phone');
exception when duplicate_object then null; end $$;

alter table complaints alter column case_id drop not null;
alter table complaints alter column complainant_id drop not null;
alter table complaints add column if not exists intake_channel intake_channel not null default 'portal';
alter table complaints add column if not exists received_at timestamptz;
alter table complaints add column if not exists intake_by uuid references profiles(id) on delete set null;
alter table complaints add column if not exists complainant_contact jsonb;

comment on column complaints.intake_channel is 'How the ACC received the complaint. portal = filed by the complainant in HakiLens.';
comment on column complaints.received_at is 'When the ACC received it (for officer intake, the date on the email or letter). Drives the due date.';
comment on column complaints.intake_by is 'The officer who registered an email, letter, walk-in or phone complaint.';
comment on column complaints.complainant_contact is 'Officer intake only: {"name","phone","email","county"} typed by the officer. No HakiLens account.';

-- A portal complaint always belongs to a case and an account; an intake complaint never does.
alter table complaints drop constraint if exists complaints_intake_shape;
alter table complaints add constraint complaints_intake_shape check (
  (intake_channel = 'portal' and case_id is not null and complainant_id is not null and intake_by is null)
  or
  (intake_channel <> 'portal' and case_id is null and complainant_id is null and intake_by is not null
   and status <> 'draft' and cardinality(shared_milestone_ids) = 0)
);
create index if not exists complaints_channel_idx on complaints (intake_channel);

-- ---------- The original email / letter text (staff only) ----------
create table if not exists intake_sources (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  source_text text not null,
  file_name text,
  file_type text,
  created_by uuid references profiles(id) on delete set null,
  -- Retention to agree with the ACC; one year is a placeholder.
  retain_until date not null default (current_date + 365),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists intake_sources_complaint_idx on intake_sources (complaint_id);
alter table intake_sources enable row level security;
drop trigger if exists intake_sources_updated_at on intake_sources;
create trigger intake_sources_updated_at before update on intake_sources
  for each row execute function set_updated_at();

drop policy if exists intake_sources_staff_read on intake_sources;
create policy intake_sources_staff_read on intake_sources for select using (public.is_staff());
drop policy if exists intake_sources_staff_insert on intake_sources;
create policy intake_sources_staff_insert on intake_sources for insert
  with check (public.is_staff() and created_by = auth.uid()
              and exists (select 1 from complaints c where c.id = complaint_id and c.intake_by = auth.uid()));
-- No update or delete policy: the original is evidence and stays as received.

-- ---------- complaints policies ----------
-- Complainants may only create DRAFTS of their own portal complaints.
drop policy if exists complaints_owner_insert on complaints;
create policy complaints_owner_insert on complaints for insert
  with check (complainant_id = auth.uid() and public.owns_case(case_id) and status = 'draft' and intake_channel = 'portal');

-- Officers may register a complaint they received by email, letter, walk-in or phone.
drop policy if exists complaints_staff_intake_insert on complaints;
create policy complaints_staff_intake_insert on complaints for insert
  with check (public.is_staff() and intake_channel <> 'portal' and intake_by = auth.uid()
              and status = 'submitted' and case_id is null and complainant_id is null);

-- ---------- Status workflow, in the database ----------
-- Mirrors TRANSITIONS in lib/workflow/status.ts. role 'officer' rows also apply to supervisors.
create or replace function public.complaint_transition_allowed(p_from complaint_status, p_to complaint_status, p_role app_role)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('submitted', 'under_review'),
    ('under_review', 'info_requested'),
    ('info_requested', 'under_review'),
    ('under_review', 'advocate_notified'),
    ('advocate_notified', 'under_review'),
    ('under_review', 'resolved'),
    ('under_review', 'referred')
  ) and p_role in ('officer', 'supervisor')
  or (p_from, p_to) in (
    ('resolved', 'closed'),
    ('referred', 'closed')
  ) and p_role = 'supervisor'
$$;

-- ---------- One guard for every write to complaints ----------
-- Runs with the caller's rights (not security definer) so current_user tells us whether this is
-- a signed-in user through the API (authenticated) or trusted server / SQL editor access.
create or replace function public.guard_complaint_write() returns trigger
language plpgsql set search_path = public, extensions as $$
declare
  v_uid uuid := auth.uid();
  v_role app_role;
begin
  -- Server code with the service role, or the SQL editor: trusted, it checked the caller itself.
  if v_uid is null or current_user not in ('authenticated', 'anon') then
    if new.status <> 'draft' and new.due_date is null then
      new.due_date := public.acc_due_date(coalesce(new.received_at, new.submitted_at, now()));
    end if;
    return new;
  end if;

  v_role := public.my_role();

  if tg_op = 'INSERT' then
    if new.intake_channel = 'portal' then
      -- Complainant draft: queue fields are never theirs to set.
      new.due_date := null;
      new.assigned_officer_id := null;
      new.embedding := null;
      new.received_at := null;
      new.intake_by := null;
      new.complainant_contact := null;
      new.reference_number := null;
      new.submitted_at := null;
    else
      -- Officer intake: received date cannot be in the future; the due date comes from it.
      if new.received_at is null or new.received_at > now() + interval '1 day' then
        raise exception 'Received date is missing or in the future';
      end if;
      new.reference_number := null; -- set by complaints_reference
      new.submitted_at := now();
      new.embedding := null;
      if v_role = 'officer' and new.assigned_officer_id is not null and new.assigned_officer_id <> v_uid then
        raise exception 'Only a supervisor can assign a complaint to someone else';
      end if;
      new.due_date := public.acc_due_date(new.received_at);
    end if;
    return new;
  end if;

  -- UPDATE
  if old.complainant_id = v_uid and old.status = 'draft' and coalesce(v_role, 'complainant') = 'complainant' then
    -- The complainant edits or submits their own draft. Locked fields keep their old values.
    if new.case_id is distinct from old.case_id or new.complainant_id is distinct from old.complainant_id
       or new.intake_channel is distinct from old.intake_channel then
      raise exception 'These complaint fields cannot be changed';
    end if;
    new.assigned_officer_id := old.assigned_officer_id;
    new.embedding := old.embedding;
    new.received_at := old.received_at;
    new.intake_by := old.intake_by;
    new.complainant_contact := old.complainant_contact;
    new.reference_number := old.reference_number;
    if new.status = 'submitted' then
      new.submitted_at := now();
      new.received_at := now();
      new.due_date := public.acc_due_date(new.received_at);
    else
      new.submitted_at := old.submitted_at;
      new.due_date := old.due_date;
    end if;
    return new;
  end if;

  if v_role in ('officer', 'supervisor') then
    if new.structured_json is distinct from old.structured_json
       or new.shared_milestone_ids is distinct from old.shared_milestone_ids
       or new.case_id is distinct from old.case_id
       or new.complainant_id is distinct from old.complainant_id
       or new.reference_number is distinct from old.reference_number
       or new.submitted_at is distinct from old.submitted_at
       or new.received_at is distinct from old.received_at
       or new.intake_channel is distinct from old.intake_channel
       or new.intake_by is distinct from old.intake_by
       or new.complainant_contact is distinct from old.complainant_contact
       or new.embedding::text is distinct from old.embedding::text
       or new.created_at is distinct from old.created_at then
      raise exception 'ACC staff can change only the status, category, assignment and due date of a filed complaint';
    end if;
    if new.status is distinct from old.status
       and not public.complaint_transition_allowed(old.status, new.status, v_role) then
      raise exception 'Moving from % to % is not allowed for %', old.status, new.status, v_role;
    end if;
    if new.assigned_officer_id is distinct from old.assigned_officer_id and v_role = 'officer'
       and not (old.assigned_officer_id is null and new.assigned_officer_id = v_uid) then
      raise exception 'Only a supervisor can assign or reassign to someone else';
    end if;
    if new.assigned_officer_id is distinct from old.assigned_officer_id and new.assigned_officer_id is not null
       and not exists (select 1 from profiles p where p.id = new.assigned_officer_id and p.role in ('officer', 'supervisor')) then
      raise exception 'Complaints can only be assigned to ACC staff';
    end if;
    if new.due_date is distinct from old.due_date and v_role <> 'supervisor' then
      raise exception 'Only a supervisor can change a due date';
    end if;
    return new;
  end if;

  -- Admins have no complaint policies; anything else reaching here is refused.
  raise exception 'Not allowed to change this complaint';
end $$;

drop trigger if exists complaints_guard_write on complaints;
-- Runs before complaints_reference (trigger names fire in alphabetical order: guard < reference).
create trigger complaints_guard_write before insert or update on complaints
  for each row execute function public.guard_complaint_write();

-- ---------- complaint_events: staff may only log events on filed complaints, as themselves ----------
drop policy if exists events_staff_insert on complaint_events;
create policy events_staff_insert on complaint_events for insert
  with check (public.is_staff() and actor_id = auth.uid()
              and event_type in ('note', 'assignment', 'status_change', 'info_request', 'ai_override')
              and exists (select 1 from complaints c where c.id = complaint_id and c.status <> 'draft'));

-- ---------- Duplicate check for officer intake (staff only) ----------
-- Nearest filed complaints by wording, plus exact matches on the advocate's LSK number or the
-- complainant's phone or email (normalised). Returns suggestions for a human, never a merge.
create or replace function public.normalise_phone(p text) returns text
language sql immutable as $$
  select nullif(right(regexp_replace(coalesce(p, ''), '\D', '', 'g'), 9), '')
$$;

create or replace function public.intake_duplicate_candidates(
  p_embedding vector(1536),
  p_lsk text,
  p_phone text,
  p_email text,
  p_limit int default 5
)
returns table (
  id uuid,
  reference_number text,
  category text,
  status complaint_status,
  intake_channel intake_channel,
  received_at timestamptz,
  similarity float,
  same_advocate boolean,
  same_contact boolean
)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_lsk text := nullif(lower(regexp_replace(coalesce(p_lsk, ''), '\s', '', 'g')), '');
  v_phone text := public.normalise_phone(p_phone);
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
begin
  if not public.is_staff() then
    raise exception 'Only ACC staff can check for duplicates';
  end if;
  return query
  with others as (
    select o.id, o.reference_number, o.category, o.status, o.intake_channel,
           coalesce(o.received_at, o.submitted_at) as received_at,
           case when p_embedding is not null and o.embedding is not null then 1 - (o.embedding <=> p_embedding) end as sim,
           (v_lsk is not null and lower(regexp_replace(coalesce(o.structured_json->'advocate_details'->>'lsk_number', ''), '\s', '', 'g')) = v_lsk) as same_adv,
           ((v_phone is not null and v_phone in (public.normalise_phone(o.structured_json->'complainant_details'->>'phone'),
                                                  public.normalise_phone(o.complainant_contact->>'phone')))
            or (v_email is not null and v_email in (lower(trim(o.structured_json->'complainant_details'->>'email')),
                                                     lower(trim(o.complainant_contact->>'email'))))) as same_contact
    from complaints o
    where o.status <> 'draft'
  )
  select x.id, x.reference_number, x.category, x.status, x.intake_channel, x.received_at, x.sim, x.same_adv, x.same_contact
  from others x
  where x.same_adv or x.same_contact or x.sim is not null
  order by x.same_contact desc, (x.sim is not null and x.sim >= 0.85) desc, x.sim desc nulls last, x.same_adv desc
  limit p_limit;
end $$;

revoke all on function public.intake_duplicate_candidates(vector, text, text, text, int) from public;
grant execute on function public.intake_duplicate_candidates(vector, text, text, text, int) to authenticated, service_role;

-- ---------- Retrieval ablation for the evaluation (vector only / full text only / hybrid) ----------
-- Used by scripts/run-evals.ts to show the hybrid design was measured, not assumed.
-- Service role only: the app itself always uses match_kb_chunks.
create or replace function public.match_kb_chunks_mode(
  query_embedding vector(1536),
  query_text text,
  mode text,
  match_count int default 6
)
returns table (id uuid, document_title text, section_label text, content text, similarity float, fts_hit boolean)
language sql stable security definer set search_path = public, extensions as $$
  with current_chunks as (
    select c.* from kb_chunks c join kb_documents d on d.id = c.document_id where d.status = 'current'
  ),
  q as (select websearch_to_tsquery('english', coalesce(query_text, '')) as tsq),
  v as (
    select c.id, c.document_id, c.section_label, c.content,
           1 - (c.embedding <=> query_embedding) as similarity, (c.tsv @@ q.tsq) as fts_hit,
           row_number() over (order by c.embedding <=> query_embedding) as rn
    from current_chunks c, q
    where mode = 'vector' and c.embedding is not null
    order by c.embedding <=> query_embedding
    limit match_count
  ),
  f as (
    select c.id, c.document_id, c.section_label, c.content,
           case when c.embedding is null then null else 1 - (c.embedding <=> query_embedding) end as similarity, true as fts_hit,
           row_number() over (order by ts_rank_cd(c.tsv, q.tsq) desc) as rn
    from current_chunks c, q
    where mode = 'fts' and c.tsv @@ q.tsq
    order by ts_rank_cd(c.tsv, q.tsq) desc
    limit match_count
  ),
  u as (select * from v union all select * from f)
  select u.id, d.title, u.section_label, u.content, u.similarity, u.fts_hit
  from u join kb_documents d on d.id = u.document_id
  order by u.rn
$$;
revoke all on function public.match_kb_chunks_mode(vector, text, text, int) from public, authenticated;
grant execute on function public.match_kb_chunks_mode(vector, text, text, int) to service_role;

-- ===== 0007_pause_clock.sql =====
-- 0007: pause the 30-day clock while the ACC waits for information from the complainant.
--
-- When a complaint moves to info_requested, clock_paused_at records when. When it leaves
-- info_requested (usually because the complainant replied), the due date moves on by the number
-- of whole Nairobi days it was paused, and paused_days keeps the running total.
-- Controlled by acc_pause_clock(), which mirrors pauseClockWhileInfoRequested in config/acc.json
-- (a unit test keeps the two the same). CONFIRM WITH THE ACC that its 30 days work this way.
-- Safe to run more than once.

alter table complaints add column if not exists clock_paused_at timestamptz;
alter table complaints add column if not exists paused_days int not null default 0;

create or replace function public.acc_pause_clock() returns boolean
  language sql immutable as $$ select true $$;

create or replace function public.pause_complaint_clock() returns trigger
language plpgsql set search_path = public as $$
declare
  v_trusted boolean := auth.uid() is null or current_user not in ('authenticated', 'anon');
  v_days int;
begin
  if tg_op = 'INSERT' then
    if not v_trusted then
      new.clock_paused_at := null;
      new.paused_days := 0;
    end if;
    if public.acc_pause_clock() and new.status = 'info_requested' and new.clock_paused_at is null then
      new.clock_paused_at := now();
    end if;
    return new;
  end if;

  -- Signed-in users never set these two directly; trusted server code and the SQL editor may.
  if not v_trusted then
    new.clock_paused_at := old.clock_paused_at;
    new.paused_days := old.paused_days;
  end if;

  if not public.acc_pause_clock() or new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'info_requested' then
    new.clock_paused_at := now();
  elsif old.status = 'info_requested' and new.clock_paused_at is not null then
    v_days := greatest(0, (now() at time zone 'Africa/Nairobi')::date - (new.clock_paused_at at time zone 'Africa/Nairobi')::date);
    if new.due_date is not null then
      new.due_date := new.due_date + v_days;
    end if;
    new.paused_days := new.paused_days + v_days;
    new.clock_paused_at := null;
  end if;
  return new;
end $$;

drop trigger if exists complaints_pause_clock on complaints;
-- Fires after complaints_guard_write (triggers fire in name order: guard < pause < reference), so
-- the guard checks what the caller asked for and this trigger then moves the due date.
create trigger complaints_pause_clock before insert or update on complaints
  for each row execute function public.pause_complaint_clock();

-- ===== 0008_advocate_reply.sql =====
-- 0008: the advocate's right of reply.
--
-- ACC staff create a reply link for a filed complaint. The link holds a random token; only its
-- SHA-256 hash is stored here, so a database read never reveals a working link. The advocate opens
-- the link without an account, reads the complaint (the complainant's contact details are left out)
-- and sends one response. Staff read links and responses; nobody signed in can write them directly:
-- the server checks the caller and writes with the service role.
-- Safe to run more than once.

create table if not exists advocate_reply_links (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  token_hash text not null unique,
  advocate_name text,
  advocate_lsk text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  respond_by date not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  first_opened_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists advocate_reply_links_complaint on advocate_reply_links (complaint_id);

create table if not exists advocate_responses (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  link_id uuid not null unique references advocate_reply_links(id) on delete cascade,
  responder_name text not null,
  response_text text not null,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists advocate_responses_complaint on advocate_responses (complaint_id);

alter table advocate_reply_links enable row level security;
alter table advocate_responses enable row level security;

drop policy if exists reply_links_staff_read on advocate_reply_links;
create policy reply_links_staff_read on advocate_reply_links for select using (public.is_staff());
drop policy if exists responses_staff_read on advocate_responses;
create policy responses_staff_read on advocate_responses for select using (public.is_staff());
-- No insert, update or delete policies: writes come only from server code with the service role.

-- ===== 0009_kb_explanations.sql =====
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

-- ===== 0010_outbound_messages.sql =====
-- 0010: messages ACC staff send to the complainant or the advocate, and how each was delivered.
--
-- One row per message per channel:
--   complainant: 'dashboard' (shown on their complaint page) and 'sms'
--   advocate:    'sms' and 'email'
-- Staff read every row. A complainant reads only the dashboard rows for their own complaint
-- (never phone numbers, emails or advocate messages). Nobody signed in writes directly: the server
-- checks the caller and writes with the service role.
-- Safe to run more than once.

create table if not exists outbound_messages (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  batch_id uuid not null,
  recipient text not null check (recipient in ('complainant', 'advocate')),
  channel text not null check (channel in ('dashboard', 'sms', 'email')),
  to_address text,
  subject text,
  body text not null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  provider_status text,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists outbound_messages_complaint on outbound_messages (complaint_id, created_at);

-- The advocate's phone and email, entered by staff (not part of what the complainant filed).
alter table complaints add column if not exists advocate_contact jsonb;

alter table outbound_messages enable row level security;

drop policy if exists outbound_staff_read on outbound_messages;
create policy outbound_staff_read on outbound_messages for select using (public.is_staff());

drop policy if exists outbound_owner_read on outbound_messages;
create policy outbound_owner_read on outbound_messages for select
  using (recipient = 'complainant' and channel = 'dashboard'
         and exists (select 1 from complaints c where c.id = complaint_id and c.complainant_id = auth.uid()));
-- No insert, update or delete policies.

-- ===== 0011_triage_votes.sql =====
-- 0011: consensus voting for triage. The AI picks the category several times (TRIAGE_VOTES,
-- default 3) and the majority wins; these columns keep how the runs voted and the share that
-- agreed, which the officer sees as the category's confidence. Older rows stay null.
-- Safe to run more than once.

alter table triage_results add column if not exists category_votes jsonb;
alter table triage_results add column if not exists category_agreement real;

alter table triage_results drop constraint if exists triage_results_category_agreement_range;
alter table triage_results add constraint triage_results_category_agreement_range
  check (category_agreement is null or (category_agreement >= 0 and category_agreement <= 1));

-- ===== 0012_integrity.sql =====
-- 0012: tamper-evident records.
--
-- 1. A receipt for every filed complaint: a SHA-256 fingerprint of exactly what was filed (reference,
--    time, the complaint text and the shared timeline entries), set by the database when the
--    complaint leaves draft and never changeable afterwards. The complainant keeps the code; anyone
--    can check it at /verify. If the stored complaint were ever altered, it would no longer match.
-- 2. A hash chain over each complaint's events (status changes, requests, replies): every event
--    carries the fingerprint of the one before it. Changing or removing an earlier event breaks
--    every fingerprint after it, and the chain's head is kept on the complaint.
-- 3. The same chain over the audit log (who did what), checked by verify_audit_chain().
-- This makes changes visible; it cannot stop someone with full database access from rewriting
-- everything at once. Publishing the heads (the receipt, a printed pack) is what anchors them.
-- Safe to run more than once.

create extension if not exists pgcrypto with schema extensions;

alter table complaints add column if not exists receipt_hash text;
alter table complaints add column if not exists events_head text;
alter table complaints add column if not exists events_count int not null default 0;
alter table complaint_events add column if not exists chain_seq int;
alter table complaint_events add column if not exists prev_hash text;
alter table complaint_events add column if not exists row_hash text;
alter table audit_log add column if not exists chain_seq bigint;
alter table audit_log add column if not exists prev_hash text;
alter table audit_log add column if not exists row_hash text;

-- ---------- 1. Receipts ----------
create or replace function public.complaint_receipt(p_reference text, p_submitted timestamptz, p_pack jsonb, p_shared uuid[])
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(
    coalesce(p_reference, '') || '|' || coalesce(to_char(p_submitted at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), '') || '|' ||
    coalesce(p_pack::text, '') || '|' || coalesce(array_to_string(p_shared, ','), ''), 'sha256'), 'hex')
$$;

create or replace function public.set_complaint_receipt() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if new.status <> 'draft' and (tg_op = 'INSERT' or old.status = 'draft') then
    new.receipt_hash := public.complaint_receipt(new.reference_number, new.submitted_at, new.structured_json, new.shared_milestone_ids);
  elsif tg_op = 'UPDATE' then
    new.receipt_hash := old.receipt_hash; -- never changes after filing
  else
    new.receipt_hash := null;
  end if;
  return new;
end $$;

-- Runs after complaints_guard_write and complaints_reference (triggers fire in name order).
drop trigger if exists complaints_zz_receipt on complaints;
create trigger complaints_zz_receipt before insert or update on complaints
  for each row execute function public.set_complaint_receipt();

-- ---------- 2. Event chain ----------
create or replace function public.event_hash(p_prev text, p_complaint uuid, p_seq int, p_type text, p_actor uuid, p_payload jsonb, p_at timestamptz)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(
    coalesce(p_prev, '') || '|' || p_complaint::text || '|' || p_seq::text || '|' || p_type || '|' || coalesce(p_actor::text, '') || '|' ||
    coalesce(p_payload::text, '{}') || '|' || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'sha256'), 'hex')
$$;

create or replace function public.chain_complaint_event() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev text;
  v_seq int;
begin
  -- One writer at a time per complaint, so two events can never claim the same place in the chain.
  perform pg_advisory_xact_lock(hashtext('complaint_events:' || new.complaint_id::text));
  select events_head, events_count into v_prev, v_seq from complaints where id = new.complaint_id;
  new.chain_seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := v_prev;
  new.row_hash := public.event_hash(v_prev, new.complaint_id, new.chain_seq, new.event_type::text, new.actor_id, new.payload_json, new.created_at);
  update complaints set events_head = new.row_hash, events_count = new.chain_seq where id = new.complaint_id;
  return new;
end $$;

drop trigger if exists complaint_events_chain on complaint_events;
create trigger complaint_events_chain before insert on complaint_events
  for each row execute function public.chain_complaint_event();

-- Hashed fields can never be edited in place.
create or replace function public.freeze_chained_row() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  raise exception 'Recorded events cannot be changed; add a new event instead';
end $$;

drop trigger if exists complaint_events_frozen on complaint_events;
create trigger complaint_events_frozen before update on complaint_events
  for each row when (old.row_hash is not null) execute function public.freeze_chained_row();

-- Backfill: chain the events that already exist, oldest first.
do $$
declare
  c record;
  e record;
  v_prev text;
  v_seq int;
begin
  for c in select id from complaints where events_head is null loop
    v_prev := null;
    v_seq := 0;
    for e in select * from complaint_events where complaint_id = c.id and row_hash is null order by created_at, id loop
      v_seq := v_seq + 1;
      update complaint_events set chain_seq = v_seq, prev_hash = v_prev,
        row_hash = public.event_hash(v_prev, e.complaint_id, v_seq, e.event_type::text, e.actor_id, e.payload_json, e.created_at)
      where id = e.id
      returning row_hash into v_prev;
    end loop;
    update complaints set events_head = v_prev, events_count = v_seq where id = c.id;
  end loop;
end $$;

-- Backfill receipts for complaints filed before this migration (the trigger only runs on change).
update complaints set receipt_hash = public.complaint_receipt(reference_number, submitted_at, structured_json, shared_milestone_ids)
where status <> 'draft' and receipt_hash is null;

-- ---------- 3. Audit chain ----------
create or replace function public.audit_hash(p_prev text, p_seq bigint, p_actor uuid, p_action text, p_type text, p_object uuid, p_at timestamptz)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(digest(
    coalesce(p_prev, '') || '|' || p_seq::text || '|' || coalesce(p_actor::text, '') || '|' || p_action || '|' || p_type || '|' ||
    coalesce(p_object::text, '') || '|' || to_char(p_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'sha256'), 'hex')
$$;

create or replace function public.chain_audit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev text;
  v_seq bigint;
begin
  perform pg_advisory_xact_lock(hashtext('audit_log'));
  select row_hash, chain_seq into v_prev, v_seq from audit_log where row_hash is not null order by chain_seq desc limit 1;
  new.chain_seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := v_prev;
  new.row_hash := public.audit_hash(v_prev, new.chain_seq, new.actor_id, new.action, new.object_type, new.object_id, new.created_at);
  return new;
end $$;

drop trigger if exists audit_log_chain on audit_log;
create trigger audit_log_chain before insert on audit_log for each row execute function public.chain_audit();
drop trigger if exists audit_log_frozen on audit_log;
create trigger audit_log_frozen before update on audit_log
  for each row when (old.row_hash is not null) execute function public.freeze_chained_row();

do $$
declare
  e record;
  v_prev text;
  v_seq bigint := 0;
begin
  if exists (select 1 from audit_log where row_hash is not null) then return; end if;
  for e in select * from audit_log order by created_at, id loop
    v_seq := v_seq + 1;
    update audit_log set chain_seq = v_seq, prev_hash = v_prev,
      row_hash = public.audit_hash(v_prev, v_seq, e.actor_id, e.action, e.object_type, e.object_id, e.created_at)
    where id = e.id returning row_hash into v_prev;
  end loop;
end $$;

-- ---------- Checks ----------
-- Recompute one complaint's chain. Staff and the complaint's owner may run it.
create or replace function public.verify_complaint_chain(p_complaint uuid)
returns table (ok boolean, events int, first_broken int)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n int := 0;
  v_head text;
  v_count int;
begin
  if auth.uid() is not null and not public.is_staff()
     and not exists (select 1 from complaints where id = p_complaint and complainant_id = auth.uid()) then
    raise exception 'Not allowed';
  end if;
  for e in select * from complaint_events where complaint_id = p_complaint order by chain_seq nulls last, created_at loop
    v_n := v_n + 1;
    if e.chain_seq is distinct from v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.event_hash(v_prev, e.complaint_id, v_n, e.event_type::text, e.actor_id, e.payload_json, e.created_at) then
      return query select false, v_n, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  select events_head, events_count into v_head, v_count from complaints where id = p_complaint;
  -- A missing last event shows as a head or count that no longer matches.
  if v_head is distinct from v_prev or coalesce(v_count, 0) <> v_n then
    return query select false, v_n, v_n + 1;
    return;
  end if;
  return query select true, v_n, null::int;
end $$;

-- Public check of a receipt: says only whether it matches, never what the complaint says.
create or replace function public.verify_receipt(p_reference text, p_code text)
returns table (found boolean, matches boolean, unchanged boolean, events int, chain_ok boolean, filed_on date)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  c record;
  v_code text := lower(regexp_replace(coalesce(p_code, ''), '[^0-9a-fA-F]', '', 'g'));
  v_chain record;
begin
  select * into c from complaints where reference_number = upper(trim(p_reference)) and status <> 'draft';
  if not found or length(v_code) < 16 then
    return query select false, false, false, 0, false, null::date;
    return;
  end if;
  select * into v_chain from public.verify_complaint_chain_internal(c.id);
  return query select true,
    c.receipt_hash like v_code || '%',
    c.receipt_hash = public.complaint_receipt(c.reference_number, c.submitted_at, c.structured_json, c.shared_milestone_ids),
    v_chain.events, v_chain.ok, (c.submitted_at at time zone 'Africa/Nairobi')::date;
end $$;

-- The chain check without the caller check, for verify_receipt (which reveals only booleans).
create or replace function public.verify_complaint_chain_internal(p_complaint uuid)
returns table (ok boolean, events int)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n int := 0;
  v_head text;
  v_count int;
begin
  for e in select * from complaint_events where complaint_id = p_complaint order by chain_seq nulls last, created_at loop
    v_n := v_n + 1;
    if e.chain_seq is distinct from v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.event_hash(v_prev, e.complaint_id, v_n, e.event_type::text, e.actor_id, e.payload_json, e.created_at) then
      return query select false, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  select events_head, events_count into v_head, v_count from complaints where id = p_complaint;
  return query select (v_head is not distinct from v_prev and coalesce(v_count, 0) = v_n), v_n;
end $$;

create or replace function public.verify_audit_chain()
returns table (ok boolean, entries bigint, first_broken bigint)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n bigint := 0;
begin
  if auth.uid() is not null and not (public.is_admin() or public.my_role() = 'supervisor') then
    raise exception 'Not allowed';
  end if;
  for e in select * from audit_log where row_hash is not null order by chain_seq loop
    v_n := v_n + 1;
    if e.chain_seq <> v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.audit_hash(v_prev, v_n, e.actor_id, e.action, e.object_type, e.object_id, e.created_at) then
      return query select false, v_n, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  return query select true, v_n, null::bigint;
end $$;

revoke all on function public.verify_complaint_chain_internal(uuid) from public, anon, authenticated;
grant execute on function public.verify_receipt(text, text) to anon, authenticated;
grant execute on function public.verify_complaint_chain(uuid) to authenticated;
grant execute on function public.verify_audit_chain() to authenticated;

-- ===== 0013_receipt_backfill.sql =====
-- 0013: fix the receipt backfill from 0012.
--
-- 0012's backfill updated complaints filed before it, but its own trigger then kept the old
-- (empty) receipt, because it treated every update of a filed complaint as "never change the
-- receipt". So complaints filed before 0012 got no receipt. Now a filed complaint that has no
-- receipt yet gets one, computed from what is stored before the update (so an edit made in the
-- same update is not absorbed into it). A receipt, once set, still never changes.
-- Safe to run more than once.

create or replace function public.set_complaint_receipt() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if new.status <> 'draft' and (tg_op = 'INSERT' or old.status = 'draft') then
    new.receipt_hash := public.complaint_receipt(new.reference_number, new.submitted_at, new.structured_json, new.shared_milestone_ids);
  elsif tg_op = 'UPDATE' and old.receipt_hash is not null then
    new.receipt_hash := old.receipt_hash; -- never changes after filing
  elsif tg_op = 'UPDATE' and old.status <> 'draft' then
    -- filed before receipts existed: fingerprint it as it stood
    new.receipt_hash := public.complaint_receipt(old.reference_number, old.submitted_at, old.structured_json, old.shared_milestone_ids);
  else
    new.receipt_hash := null;
  end if;
  return new;
end $$;

update complaints set receipt_hash = public.complaint_receipt(reference_number, submitted_at, structured_json, shared_milestone_ids)
where status <> 'draft' and receipt_hash is null;

-- ===== 0014_case_ownership.sql =====
-- 0014: account deletion, returning a case, and who may work a case.
--
-- 1. Deleting an account works again. Migration 0012 froze every recorded event, and deleting an
--    account clears the person's id from the events they made, which counts as a change. So
--    "Delete my data" was refused. Now the one change allowed on a frozen row is clearing the
--    actor's id. The random id is kept in actor_ref (it points to nobody once the account is
--    gone), so the fingerprints still verify and nothing else can be altered.
-- 2. A supervisor can send a resolved or referred complaint back to review, with a reason.
-- 3. Only the assigned officer, or a supervisor, can move a complaint or change its category.
--    Any officer can still read it, add a note, and take an unassigned one.
-- Safe to run more than once.

set search_path = public, extensions;

-- ---------- 1. Account deletion and the chains ----------
alter table complaint_events add column if not exists actor_ref uuid;
alter table audit_log add column if not exists actor_ref uuid;
comment on column complaint_events.actor_ref is 'Who made the event, kept after the account is deleted so the fingerprint still verifies. Not linked to any table.';
comment on column audit_log.actor_ref is 'Who did it, kept after the account is deleted so the fingerprint still verifies. Not linked to any table.';

create or replace function public.freeze_chained_row() returns trigger
language plpgsql set search_path = public, extensions as $$
declare
  v_old jsonb := to_jsonb(old) - 'actor_id' - 'updated_at';
  v_new jsonb := to_jsonb(new) - 'actor_id' - 'updated_at';
begin
  -- The account behind this row was deleted: its id is cleared and everything else is the same.
  if new.actor_id is null and old.actor_id is not null and old.actor_ref = old.actor_id and v_old = v_new then
    return new;
  end if;
  raise exception 'Recorded events cannot be changed; add a new event instead';
end $$;

alter table complaint_events disable trigger complaint_events_frozen;
update complaint_events set actor_ref = actor_id where actor_ref is null and actor_id is not null;
alter table complaint_events enable trigger complaint_events_frozen;
alter table audit_log disable trigger audit_log_frozen;
update audit_log set actor_ref = actor_id where actor_ref is null and actor_id is not null;
alter table audit_log enable trigger audit_log_frozen;

create or replace function public.chain_complaint_event() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev text;
  v_seq int;
begin
  -- One writer at a time per complaint, so two events can never claim the same place in the chain.
  perform pg_advisory_xact_lock(hashtext('complaint_events:' || new.complaint_id::text));
  select events_head, events_count into v_prev, v_seq from complaints where id = new.complaint_id;
  new.chain_seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := v_prev;
  new.row_hash := public.event_hash(v_prev, new.complaint_id, new.chain_seq, new.event_type::text, new.actor_id, new.payload_json, new.created_at);
  new.actor_ref := new.actor_id;
  update complaints set events_head = new.row_hash, events_count = new.chain_seq where id = new.complaint_id;
  return new;
end $$;

create or replace function public.chain_audit() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_prev text;
  v_seq bigint;
begin
  perform pg_advisory_xact_lock(hashtext('audit_log'));
  select row_hash, chain_seq into v_prev, v_seq from audit_log where row_hash is not null order by chain_seq desc limit 1;
  new.chain_seq := coalesce(v_seq, 0) + 1;
  new.prev_hash := v_prev;
  new.row_hash := public.audit_hash(v_prev, new.chain_seq, new.actor_id, new.action, new.object_type, new.object_id, new.created_at);
  new.actor_ref := new.actor_id;
  return new;
end $$;

create or replace function public.verify_complaint_chain(p_complaint uuid)
returns table (ok boolean, events int, first_broken int)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n int := 0;
  v_head text;
  v_count int;
begin
  if auth.uid() is not null and not public.is_staff()
     and not exists (select 1 from complaints where id = p_complaint and complainant_id = auth.uid()) then
    raise exception 'Not allowed';
  end if;
  for e in select * from complaint_events where complaint_id = p_complaint order by chain_seq nulls last, created_at loop
    v_n := v_n + 1;
    if e.chain_seq is distinct from v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.event_hash(v_prev, e.complaint_id, v_n, e.event_type::text, coalesce(e.actor_id, e.actor_ref), e.payload_json, e.created_at) then
      return query select false, v_n, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  select events_head, events_count into v_head, v_count from complaints where id = p_complaint;
  -- A missing last event shows as a head or count that no longer matches.
  if v_head is distinct from v_prev or coalesce(v_count, 0) <> v_n then
    return query select false, v_n, v_n + 1;
    return;
  end if;
  return query select true, v_n, null::int;
end $$;

create or replace function public.verify_complaint_chain_internal(p_complaint uuid)
returns table (ok boolean, events int)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n int := 0;
  v_head text;
  v_count int;
begin
  for e in select * from complaint_events where complaint_id = p_complaint order by chain_seq nulls last, created_at loop
    v_n := v_n + 1;
    if e.chain_seq is distinct from v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.event_hash(v_prev, e.complaint_id, v_n, e.event_type::text, coalesce(e.actor_id, e.actor_ref), e.payload_json, e.created_at) then
      return query select false, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  select events_head, events_count into v_head, v_count from complaints where id = p_complaint;
  return query select (v_head is not distinct from v_prev and coalesce(v_count, 0) = v_n), v_n;
end $$;

create or replace function public.verify_audit_chain()
returns table (ok boolean, entries bigint, first_broken bigint)
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  e record;
  v_prev text := null;
  v_n bigint := 0;
begin
  if auth.uid() is not null and not (public.is_admin() or public.my_role() = 'supervisor') then
    raise exception 'Not allowed';
  end if;
  for e in select * from audit_log where row_hash is not null order by chain_seq loop
    v_n := v_n + 1;
    if e.chain_seq <> v_n or e.prev_hash is distinct from v_prev
       or e.row_hash is distinct from public.audit_hash(v_prev, v_n, coalesce(e.actor_id, e.actor_ref), e.action, e.object_type, e.object_id, e.created_at) then
      return query select false, v_n, v_n;
      return;
    end if;
    v_prev := e.row_hash;
  end loop;
  return query select true, v_n, null::bigint;
end $$;

revoke all on function public.verify_complaint_chain_internal(uuid) from public, anon, authenticated;

-- ---------- 2. Status workflow, with "send back" ----------
-- Mirrors TRANSITIONS in lib/workflow/status.ts (tests/unit/db-guards.test.ts checks this).
create or replace function public.complaint_transition_allowed(p_from complaint_status, p_to complaint_status, p_role app_role)
returns boolean language sql immutable as $$
  select (p_from, p_to) in (
    ('submitted', 'under_review'),
    ('under_review', 'info_requested'),
    ('info_requested', 'under_review'),
    ('under_review', 'advocate_notified'),
    ('advocate_notified', 'under_review'),
    ('under_review', 'resolved'),
    ('under_review', 'referred')
  ) and p_role in ('officer', 'supervisor')
  or (p_from, p_to) in (
    ('resolved', 'closed'),
    ('referred', 'closed'),
    ('resolved', 'under_review'),
    ('referred', 'under_review')
  ) and p_role = 'supervisor'
$$;

-- ---------- 3. Who may work a case ----------
create or replace function public.guard_case_owner() returns trigger
language plpgsql set search_path = public, extensions as $$
begin
  if auth.uid() is null or current_user not in ('authenticated', 'anon') then return new; end if;
  if public.my_role() = 'officer'
     and (new.status is distinct from old.status or new.category is distinct from old.category)
     and new.assigned_officer_id is distinct from auth.uid() then
    raise exception 'This complaint is not assigned to you';
  end if;
  return new;
end $$;
drop trigger if exists complaints_owner_guard on complaints;
create trigger complaints_owner_guard before update on complaints
  for each row execute function public.guard_case_owner();

create or replace function public.can_work_case(p_complaint uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.my_role() = 'supervisor'
      or (public.my_role() = 'officer'
          and exists (select 1 from complaints c where c.id = p_complaint and (c.assigned_officer_id = auth.uid() or c.intake_by = auth.uid())))
$$;

drop policy if exists events_staff_insert on complaint_events;
create policy events_staff_insert on complaint_events for insert
  with check (public.is_staff() and actor_id = auth.uid()
              and event_type in ('note', 'assignment', 'status_change', 'info_request', 'ai_override')
              and exists (select 1 from complaints c where c.id = complaint_id and c.status <> 'draft')
              and (event_type = 'note' or public.can_work_case(complaint_id)));

drop policy if exists triage_staff_update on triage_results;
create policy triage_staff_update on triage_results for update
  using (public.is_staff() and public.can_work_case(complaint_id))
  with check (public.is_staff() and public.can_work_case(complaint_id));

-- ===== 0015_staff_tools.sql =====
-- 0015: officer tools and the supervisor's agent.
--
-- Officer tools: papers on file with both readings (complaint_documents), the saved case brief
-- (case_briefs), and letters that need a supervisor (staff_letters).
-- Supervisor: what each officer can take on (staff_profiles, staff_leave, staff_conflicts), office
-- rules in plain words (office_rules), and every agent run and proposal (agent_runs, agent_proposals).
-- Rows that follow a check in the server (papers, letters, briefs, runs, proposals) are written by
-- the server only; signed-in users can read them according to the policies below.
-- Safe to run more than once.

set search_path = public, extensions;

-- ---------- papers on file ----------
create table if not exists complaint_documents (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  uploaded_by uuid references profiles(id) on delete set null,
  file_name text not null,
  file_type text not null,
  size_bytes int not null check (size_bytes > 0),
  sha256 text not null,
  storage_path text not null,
  -- Two independent readings, what they agree on, and which fields an officer must look at.
  reading_a jsonb,
  reading_b jsonb,
  readers jsonb not null default '{}'::jsonb,
  agreed jsonb,
  check_fields text[] not null default '{}',
  -- What the officer confirmed. Only confirmed papers count as evidence anywhere.
  fields jsonb,
  corrected_fields text[] not null default '{}',
  confirmed_by uuid references profiles(id) on delete set null,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (complaint_id, sha256)
);
create index if not exists complaint_documents_complaint on complaint_documents (complaint_id);

insert into storage.buckets (id, name, public) values ('case-papers', 'case-papers', false) on conflict (id) do nothing;
-- No storage policy for this bucket: files are reached only through the server, which checks the
-- person and hands out a link that expires after a minute.

-- ---------- case brief ----------
create table if not exists case_briefs (
  complaint_id uuid primary key references complaints(id) on delete cascade,
  -- Fingerprint of the facts it was written from, so a brief is shown as out of date when they change.
  facts_hash text not null,
  brief jsonb not null,
  dropped jsonb not null default '[]'::jsonb,
  made_by text not null check (made_by in ('ai', 'rules')),
  model text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- letters that need a supervisor ----------
create table if not exists staff_letters (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references complaints(id) on delete cascade,
  created_by uuid references profiles(id) on delete set null,
  body text not null,
  -- An approval covers exactly this wording, once.
  body_hash text not null,
  verdict text not null check (verdict in ('ok', 'review', 'block')),
  findings jsonb not null default '[]'::jsonb,
  reason text,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'returned', 'sent')),
  reviewed_by uuid references profiles(id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists staff_letters_complaint on staff_letters (complaint_id, status);

-- ---------- what each officer can take on ----------
create table if not exists staff_profiles (
  staff_id uuid primary key references profiles(id) on delete cascade,
  languages text[] not null default '{en}',
  categories text[] not null default '{}',
  max_open int not null default 20 check (max_open between 0 and 200),
  senior boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists staff_leave (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references profiles(id) on delete cascade,
  from_date date not null,
  to_date date not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (to_date >= from_date)
);
-- An officer who must not deal with an advocate. The reason is never stored.
create table if not exists staff_conflicts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references profiles(id) on delete cascade,
  lsk_number text not null,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id, lsk_number)
);

-- ---------- office rules ----------
create table if not exists office_rules (
  id uuid primary key default gen_random_uuid(),
  rule jsonb not null,
  readback text not null,
  source_text text,
  active boolean not null default true,
  created_by uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- the agent's record ----------
create table if not exists agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  question text not null,
  answer text not null,
  made_by text not null check (made_by in ('ai', 'rules')),
  model text,
  steps jsonb not null default '[]'::jsonb,
  -- What the answer check found in the AI's own wording, before it was corrected or replaced.
  problems jsonb not null default '[]'::jsonb,
  latency_ms int,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists agent_proposals (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references agent_runs(id) on delete cascade,
  kind text not null check (kind in ('reassign', 'rule', 'send_back')),
  title text not null,
  detail jsonb not null default '[]'::jsonb,
  payload jsonb not null,
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'rejected', 'out_of_date')),
  decided_by uuid references profiles(id) on delete set null,
  decided_at timestamptz,
  outcome text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists agent_proposals_status on agent_proposals (status, created_at desc);

-- ---------- row level security ----------
do $$
declare t text;
begin
  foreach t in array array['complaint_documents','case_briefs','staff_letters','staff_profiles','staff_leave','staff_conflicts','office_rules','agent_runs','agent_proposals'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop trigger if exists %I_updated_at on %I', t, t);
    execute format('create trigger %I_updated_at before update on %I for each row execute function set_updated_at()', t, t);
  end loop;
  -- Case tools: any ACC officer or supervisor can read. Never complainants, advocates or admins.
  foreach t in array array['complaint_documents','case_briefs','staff_letters','staff_profiles','staff_leave','office_rules'] loop
    execute format('drop policy if exists %I_staff_read on %I', t, t);
    execute format('create policy %I_staff_read on %I for select using (public.is_staff())', t, t);
  end loop;
  -- The agent's record is the supervisor's.
  foreach t in array array['agent_runs','agent_proposals'] loop
    execute format('drop policy if exists %I_supervisor_read on %I', t, t);
    execute format('create policy %I_supervisor_read on %I for select using (public.my_role() = ''supervisor'')', t, t);
  end loop;
  -- The supervisor keeps the team's details and the office rules.
  foreach t in array array['staff_profiles','staff_leave','office_rules'] loop
    execute format('drop policy if exists %I_supervisor_write on %I', t, t);
    execute format('create policy %I_supervisor_write on %I for all using (public.my_role() = ''supervisor'') with check (public.my_role() = ''supervisor'')', t, t);
  end loop;
end $$;
-- Conflicts: an officer declares and sees their own; a supervisor sees and keeps all.
drop policy if exists staff_conflicts_read on staff_conflicts;
create policy staff_conflicts_read on staff_conflicts for select using (public.my_role() = 'supervisor' or (public.is_staff() and staff_id = auth.uid()));
drop policy if exists staff_conflicts_insert on staff_conflicts;
create policy staff_conflicts_insert on staff_conflicts for insert with check (created_by = auth.uid() and (public.my_role() = 'supervisor' or (public.is_staff() and staff_id = auth.uid())));
drop policy if exists staff_conflicts_delete on staff_conflicts;
create policy staff_conflicts_delete on staff_conflicts for delete using (public.my_role() = 'supervisor');

