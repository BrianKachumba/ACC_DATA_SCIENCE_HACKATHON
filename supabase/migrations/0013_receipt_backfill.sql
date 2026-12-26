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
