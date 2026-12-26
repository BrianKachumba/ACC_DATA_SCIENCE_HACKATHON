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
