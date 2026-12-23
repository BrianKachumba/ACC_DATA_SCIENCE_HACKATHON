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
