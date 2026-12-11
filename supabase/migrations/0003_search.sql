-- Hybrid retrieval (Spec Section 10.2): vector top 20 + full-text top 20, merged with
-- reciprocal rank fusion, current documents only. Returns the best vector similarity
-- so the app can apply the "no source found" threshold.

set search_path = public, extensions;

create or replace function public.match_kb_chunks(
  query_embedding vector(1536),
  query_text text,
  match_count int default 6,
  rrf_k int default 60
)
returns table (
  id uuid,
  document_id uuid,
  document_title text,
  source_url text,
  section_label text,
  content text,
  similarity float,
  rrf_score float
)
language sql stable security definer set search_path = public, extensions as $$
  with current_chunks as (
    select c.* from kb_chunks c
    join kb_documents d on d.id = c.document_id
    where d.status = 'current'
  ),
  vec as (
    select id, 1 - (embedding <=> query_embedding) as similarity,
           row_number() over (order by embedding <=> query_embedding) as rnk
    from current_chunks
    where embedding is not null
    order by embedding <=> query_embedding
    limit 20
  ),
  fts as (
    select id, row_number() over (order by ts_rank_cd(tsv, q) desc) as rnk
    from current_chunks, websearch_to_tsquery('english', query_text) q
    where tsv @@ q
    order by ts_rank_cd(tsv, q) desc
    limit 20
  ),
  fused as (
    select coalesce(v.id, f.id) as id,
           coalesce(1.0 / (rrf_k + v.rnk), 0) + coalesce(1.0 / (rrf_k + f.rnk), 0) as rrf_score,
           v.similarity
    from vec v full outer join fts f on v.id = f.id
  )
  select c.id, c.document_id, d.title, d.source_url, c.section_label, c.content,
         coalesce(fu.similarity, 1 - (c.embedding <=> query_embedding)) as similarity,
         fu.rrf_score
  from fused fu
  join kb_chunks c on c.id = fu.id
  join kb_documents d on d.id = c.document_id
  order by fu.rrf_score desc
  limit match_count
$$;

grant execute on function public.match_kb_chunks(vector, text, int, int) to authenticated, service_role;
