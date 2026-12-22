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
