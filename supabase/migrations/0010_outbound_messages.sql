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
