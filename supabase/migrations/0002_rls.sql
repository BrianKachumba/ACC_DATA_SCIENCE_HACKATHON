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
