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
