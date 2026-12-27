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
