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
