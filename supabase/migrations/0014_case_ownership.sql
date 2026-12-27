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
