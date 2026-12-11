-- Access tests (Spec Section 14.2). Run with supabase/tests/run-local.sh.
-- A, B = complainants, O = officer. Any failed check raises an exception.
\set ON_ERROR_STOP 1
set search_path = public, extensions;
insert into auth.users (id, email, raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','a@test','{"full_name":"Wanjiru","consent_version":"v1"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','b@test','{"full_name":"Otieno","consent_version":"v1"}'),
 ('cccccccc-0000-0000-0000-000000000003','o@test','{"full_name":"Officer"}');
update profiles set role='officer' where id='cccccccc-0000-0000-0000-000000000003';

-- Seed as service role
insert into cases (id, owner_id, title, case_type, stage) values
 ('11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','Plot dispute','Land','S3'),
 ('22222222-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-000000000002','Fees','Other','S6');
insert into milestones (id, case_id, occurred_on, kind, raw_text) values
 ('33333333-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002','2026-10-01','payment','Paid 80,000'),
 ('33333333-0000-0000-0000-000000000002','22222222-0000-0000-0000-000000000002','2026-10-05','event','Private note not shared');

set role authenticated;

-- 1. A cannot see B's case
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from cases) <> 1 then raise exception 'FAIL: A sees % cases', (select count(*) from cases); end if;
  if (select count(*) from milestones) <> 0 then raise exception 'FAIL: A sees B milestones'; end if;
  raise notice 'PASS 1: complainant A sees only own case';
end $$;

-- 2. A cannot insert into B's case
do $$ begin
  begin
    insert into milestones (case_id, occurred_on, kind, raw_text) values ('22222222-0000-0000-0000-000000000002','2026-10-01','event','x');
    raise exception 'FAIL: A wrote to B case';
  exception when insufficient_privilege then raise notice 'PASS 2: A cannot write to B case';
  end;
end $$;

-- 3. A cannot promote self
do $$ begin
  begin
    update profiles set role='admin' where id = auth.uid();
    raise exception 'FAIL: self promotion allowed';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 3: cannot self-promote role';
  end;
end $$;

-- 4. Officer cannot read unfiled cases or any milestones yet
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from cases) <> 0 then raise exception 'FAIL: officer sees cases'; end if;
  if (select count(*) from milestones) <> 0 then raise exception 'FAIL: officer sees milestones'; end if;
  raise notice 'PASS 4: officer sees no unfiled cases or milestones';
end $$;

-- B files a complaint sharing only one milestone
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into complaints (id, case_id, complainant_id, structured_json, status, shared_milestone_ids)
values ('44444444-0000-0000-0000-000000000001','22222222-0000-0000-0000-000000000002',
        'bbbbbbbb-0000-0000-0000-000000000002','{}','draft', array['33333333-0000-0000-0000-000000000001']::uuid[]);

-- 5. Officer cannot see a draft complaint
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from complaints) <> 0 then raise exception 'FAIL: officer sees draft complaint'; end if;
  raise notice 'PASS 5: officer cannot see draft complaints';
end $$;

set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
update complaints set status='submitted' where id='44444444-0000-0000-0000-000000000001';

-- 6. Officer sees submitted complaint, reference number assigned, ONLY the shared milestone
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from complaints) <> 1 then raise exception 'FAIL: officer cannot see submitted complaint'; end if;
  if (select reference_number from complaints) not like 'ACC-____-000001' then raise exception 'FAIL: bad ref %', (select reference_number from complaints); end if;
  if (select count(*) from milestones) <> 1 then raise exception 'FAIL: officer sees % milestones', (select count(*) from milestones); end if;
  if (select count(*) from cases) <> 0 then raise exception 'FAIL: officer sees case row'; end if;
  raise notice 'PASS 6: officer sees complaint % and only shared milestone', (select reference_number from complaints);
end $$;

-- 7. Complainant can no longer edit a submitted complaint
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ declare n int; begin
  update complaints set category='x' where id='44444444-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: complainant edited submitted complaint'; end if;
  raise notice 'PASS 7: submitted complaint locked for complainant';
end $$;

-- 8. A still cannot see B's complaint
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from complaints) <> 0 then raise exception 'FAIL: A sees B complaint'; end if;
  raise notice 'PASS 8: A cannot see B complaint';
end $$;

-- 9. Complainant cannot read triage results or private notes
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
insert into complaint_events (complaint_id, actor_id, event_type, payload_json)
values ('44444444-0000-0000-0000-000000000001','cccccccc-0000-0000-0000-000000000003','note','{"text":"private"}');
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  if (select count(*) from complaint_events where event_type='note') <> 0 then raise exception 'FAIL: complainant sees notes'; end if;
  if (select count(*) from triage_results) <> 0 then raise exception 'FAIL: complainant sees triage'; end if;
  raise notice 'PASS 9: complainant cannot see officer notes or triage';
end $$;

-- 10. Non-admin cannot write knowledge base
do $$ begin
  begin
    insert into kb_documents (title, source_name, doc_type) values ('x','x','guide');
    raise exception 'FAIL: complainant wrote KB';
  exception when insufficient_privilege then raise notice 'PASS 10: only admins write the knowledge base';
  end;
end $$;
-- 11. Cannot share another user's milestone in a complaint
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  begin
    insert into complaints (case_id, complainant_id, structured_json, status, shared_milestone_ids)
    values ('11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','{}','draft',
            array['33333333-0000-0000-0000-000000000002']::uuid[]);
    raise exception 'FAIL: shared foreign milestone';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 11: cannot share another user''s milestone';
  end;
end $$;
-- 12. Similar complaints: staff only, never drafts, matches same advocate
reset role;
update complaints set structured_json = '{"advocate_details":{"lsk_number":"DEMO/1"}}',
  embedding = (select array_agg(case when i=1 then 1 else 0 end)::vector from generate_series(1,1536) i)
  where id = '44444444-0000-0000-0000-000000000001';
insert into milestones (id, case_id, occurred_on, kind, raw_text) values
 ('33333333-0000-0000-0000-000000000009','22222222-0000-0000-0000-000000000002','2026-11-01','event','Second matter');
insert into complaints (id, case_id, complainant_id, structured_json, status, shared_milestone_ids, embedding) values
 ('44444444-0000-0000-0000-000000000002','22222222-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-000000000002',
  '{"advocate_details":{"lsk_number":" demo/1 "}}','submitted', array['33333333-0000-0000-0000-000000000009']::uuid[],
  (select array_agg(case when i in (1,2) then 1 else 0 end)::vector from generate_series(1,1536) i)),
 ('44444444-0000-0000-0000-000000000003','22222222-0000-0000-0000-000000000002','bbbbbbbb-0000-0000-0000-000000000002',
  '{"advocate_details":{"lsk_number":"DEMO/1"}}','draft', '{}', null);
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ declare n int; s boolean; begin
  select count(*), bool_and(same_advocate) into n, s from similar_complaints('44444444-0000-0000-0000-000000000001', 5);
  if n <> 1 then raise exception 'FAIL: expected 1 similar complaint (draft excluded), got %', n; end if;
  if not s then raise exception 'FAIL: same advocate not detected'; end if;
  raise notice 'PASS 12: staff see similar complaints, drafts excluded, same advocate matched';
end $$;
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  begin
    perform * from similar_complaints('44444444-0000-0000-0000-000000000001', 5);
    raise exception 'FAIL: complainant compared complaints';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 13: complainants cannot compare complaints';
  end;
end $$;
reset role;
