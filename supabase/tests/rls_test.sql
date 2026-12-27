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

-- ===================== 0006: access fixes and officer intake =====================
-- D = supervisor, E = second officer.
reset role;
set request.jwt.claim.sub = '';
insert into auth.users (id, email, raw_user_meta_data) values
 ('dddddddd-0000-0000-0000-000000000004','s@test','{"full_name":"Supervisor"}'),
 ('eeeeeeee-0000-0000-0000-000000000005','o2@test','{"full_name":"Officer Two"}');
update profiles set role='supervisor' where id='dddddddd-0000-0000-0000-000000000004';
update profiles set role='officer' where id='eeeeeeee-0000-0000-0000-000000000005';
insert into cases (id, owner_id, title, case_type, stage) values
 ('55555555-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000001','Fees','Other','S6');
set role authenticated;

-- 14. A complainant cannot insert a complaint directly as submitted (skipping the declaration).
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  begin
    insert into complaints (case_id, complainant_id, structured_json, status)
    values ('55555555-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000001','{}','submitted');
    raise exception 'FAIL: complainant inserted a submitted complaint';
  exception when insufficient_privilege then raise notice 'PASS 14: complainants can only insert drafts';
  end;
end $$;

-- 15. Queue fields set by a complainant are ignored; the due date is set by the database on submit.
insert into complaints (id, case_id, complainant_id, structured_json, status, due_date, assigned_officer_id)
values ('66666666-0000-0000-0000-000000000006','55555555-0000-0000-0000-000000000005','aaaaaaaa-0000-0000-0000-000000000001',
        '{"advocate_details":{"lsk_number":"P.105/0001/10"},"complainant_details":{"phone":"0700 000 111"}}','draft','2000-01-01','cccccccc-0000-0000-0000-000000000003');
do $$ begin
  if (select due_date from complaints where id='66666666-0000-0000-0000-000000000006') is not null then raise exception 'FAIL: complainant set a due date'; end if;
  if (select assigned_officer_id from complaints where id='66666666-0000-0000-0000-000000000006') is not null then raise exception 'FAIL: complainant assigned an officer'; end if;
  update complaints set status='submitted', due_date='2000-01-01' where id='66666666-0000-0000-0000-000000000006';
  if (select due_date from complaints where id='66666666-0000-0000-0000-000000000006') <> public.acc_due_date(now()) then
    raise exception 'FAIL: due date % was not set by the database', (select due_date from complaints where id='66666666-0000-0000-0000-000000000006');
  end if;
  raise notice 'PASS 15: complainants cannot set due date or assignment; the database sets the due date';
end $$;

-- 16. An officer cannot rewrite the complainant's words or widen the shared timeline entries.
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  begin
    update complaints set structured_json = '{"issues_raised":["rewritten"]}' where id='44444444-0000-0000-0000-000000000001';
    raise exception 'FAIL: officer rewrote structured_json';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update complaints set shared_milestone_ids = array['33333333-0000-0000-0000-000000000001','33333333-0000-0000-0000-000000000002']::uuid[]
      where id='44444444-0000-0000-0000-000000000001';
    raise exception 'FAIL: officer widened shared milestones';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  if exists (select 1 from milestones where id = '33333333-0000-0000-0000-000000000002') then raise exception 'FAIL: officer sees private milestone'; end if;
  raise notice 'PASS 16: officers cannot edit the complaint text or the shared timeline';
end $$;

-- 17. The status workflow is enforced in the database.
do $$ begin
  begin
    update complaints set status='resolved' where id='44444444-0000-0000-0000-000000000001';
    raise exception 'FAIL: officer skipped submitted -> resolved';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  update complaints set status='under_review', assigned_officer_id='cccccccc-0000-0000-0000-000000000003' where id='44444444-0000-0000-0000-000000000001';
  update complaints set status='resolved' where id='44444444-0000-0000-0000-000000000001';
  begin
    update complaints set status='closed' where id='44444444-0000-0000-0000-000000000001';
    raise exception 'FAIL: officer closed a complaint';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS 17: officers follow the workflow; only supervisors close';
end $$;

-- 18. Officers cannot change due dates or reassign; supervisors can.
do $$ begin
  begin
    update complaints set due_date='2099-01-01' where id='66666666-0000-0000-0000-000000000006';
    raise exception 'FAIL: officer changed a due date';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  begin
    update complaints set assigned_officer_id='eeeeeeee-0000-0000-0000-000000000005' where id='44444444-0000-0000-0000-000000000001';
    raise exception 'FAIL: officer reassigned to someone else';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS 18: officers cannot change due dates or reassign';
end $$;
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000004';
do $$ begin
  update complaints set status='closed' where id='44444444-0000-0000-0000-000000000001';
  update complaints set due_date='2099-01-01', assigned_officer_id='eeeeeeee-0000-0000-0000-000000000005' where id='66666666-0000-0000-0000-000000000006';
  begin
    update complaints set assigned_officer_id='aaaaaaaa-0000-0000-0000-000000000001' where id='66666666-0000-0000-0000-000000000006';
    raise exception 'FAIL: assigned to a complainant';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS 19: supervisors close, reassign and change due dates, only to staff';
end $$;

-- 20. Officer intake: an officer registers an emailed complaint; the due date runs from receipt.
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
insert into complaints (id, structured_json, status, intake_channel, received_at, intake_by, complainant_contact, category)
values ('77777777-0000-0000-0000-000000000007',
        '{"advocate_details":{"lsk_number":"P.105/0001/10"}}', 'submitted', 'email', now() - interval '10 days',
        'cccccccc-0000-0000-0000-000000000003', '{"name":"Achieng","phone":"+254 700 000 111"}', 'Handling of client money');
insert into intake_sources (complaint_id, source_text, created_by)
values ('77777777-0000-0000-0000-000000000007', 'From: achieng@example.com ...', 'cccccccc-0000-0000-0000-000000000003');
do $$ begin
  if (select reference_number from complaints where id='77777777-0000-0000-0000-000000000007') not like 'ACC-____-______' then raise exception 'FAIL: no reference'; end if;
  if (select due_date from complaints where id='77777777-0000-0000-0000-000000000007') <> public.acc_due_date(now() - interval '10 days') then
    raise exception 'FAIL: intake due date not from received_at';
  end if;
  raise notice 'PASS 20: officers register intake complaints; due date counts from receipt';
end $$;

-- 21. Intake rules: no intake in someone else's name, no future received date, no portal-shaped intake.
do $$ begin
  begin
    insert into complaints (structured_json, status, intake_channel, received_at, intake_by)
    values ('{}','submitted','letter', now(), 'eeeeeeee-0000-0000-0000-000000000005');
    raise exception 'FAIL: intake in another officer''s name';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into complaints (structured_json, status, intake_channel, received_at, intake_by)
    values ('{}','submitted','letter', now() + interval '5 days', 'cccccccc-0000-0000-0000-000000000003');
    raise exception 'FAIL: future received date';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS 21: intake must be in the officer''s own name with a real received date';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  begin
    insert into complaints (structured_json, status, intake_channel, received_at, intake_by)
    values ('{}','submitted','email', now(), 'aaaaaaaa-0000-0000-0000-000000000001');
    raise exception 'FAIL: complainant used officer intake';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from intake_sources) <> 0 then raise exception 'FAIL: complainant reads intake sources'; end if;
  if (select count(*) from complaints where intake_channel <> 'portal') <> 0 then raise exception 'FAIL: complainant sees intake complaint'; end if;
  raise notice 'PASS 22: complainants cannot use intake or read the original emails';
end $$;

-- 23. Duplicate check: staff only; matches the same phone number written differently.
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
do $$ declare n int; begin
  if (select count(*) from intake_sources) <> 1 then raise exception 'FAIL: staff cannot read intake sources'; end if;
  select count(*) into n from intake_duplicate_candidates(null, null, '0700000111', null, 5) where same_contact;
  if n <> 2 then raise exception 'FAIL: expected 2 same-contact matches, got %', n; end if;
  select count(*) into n from intake_duplicate_candidates(null, 'p.105/0001/10', null, null, 5) where same_advocate;
  if n <> 2 then raise exception 'FAIL: expected 2 same-advocate matches, got %', n; end if;
  raise notice 'PASS 23: duplicate check matches phone and LSK number across portal and intake';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  begin
    perform * from intake_duplicate_candidates(null, null, '0700000111', null, 5);
    raise exception 'FAIL: complainant ran duplicate check';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 24: complainants cannot run the duplicate check';
  end;
end $$;

-- 25. The complainant reply route (service role) can still move info_requested back to under_review.
reset role;
set request.jwt.claim.sub = '';
update complaints set status='info_requested' where id='66666666-0000-0000-0000-000000000006';
update complaints set status='under_review' where id='66666666-0000-0000-0000-000000000006';
do $$ begin
  if (select status from complaints where id='66666666-0000-0000-0000-000000000006') <> 'under_review' then raise exception 'FAIL: service write blocked'; end if;
  raise notice 'PASS 25: trusted server writes still work';
end $$;
reset role;

-- 26. Pausing the clock: info_requested records the pause; leaving it moves the due date on.
reset role;
set request.jwt.claim.sub = '';
update complaints set status='info_requested' where id='66666666-0000-0000-0000-000000000006';
do $$ begin
  if (select clock_paused_at from complaints where id='66666666-0000-0000-0000-000000000006') is null then raise exception 'FAIL: pause not recorded'; end if;
  raise notice 'PASS 26: moving to info_requested pauses the clock';
end $$;
-- Pretend the request went out 5 days ago (trusted write), then the complainant replies.
update complaints set clock_paused_at = now() - interval '5 days', due_date = date '2027-01-10' where id='66666666-0000-0000-0000-000000000006';
update complaints set status='under_review' where id='66666666-0000-0000-0000-000000000006';
do $$ declare r record; begin
  select due_date, paused_days, clock_paused_at into r from complaints where id='66666666-0000-0000-0000-000000000006';
  if r.due_date <> date '2027-01-15' then raise exception 'FAIL: due date not moved on 5 days (got %)', r.due_date; end if;
  if r.paused_days <> 5 or r.clock_paused_at is not null then raise exception 'FAIL: pause not closed (% days, %)', r.paused_days, r.clock_paused_at; end if;
  raise notice 'PASS 27: the due date moves on by the days paused';
end $$;

-- 28. Staff cannot set the pause fields themselves.
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
update complaints set clock_paused_at = now() - interval '40 days', paused_days = 40 where id='66666666-0000-0000-0000-000000000006';
do $$ begin
  if (select paused_days from complaints where id='66666666-0000-0000-0000-000000000006') <> 5 then raise exception 'FAIL: staff changed paused_days'; end if;
  raise notice 'PASS 28: the pause fields are set by the database only';
end $$;
reset role;

-- 29. Advocate reply links and responses: staff read them, nobody signed in writes them.
reset role;
set request.jwt.claim.sub = '';
insert into advocate_reply_links (id, complaint_id, token_hash, respond_by, expires_at)
values ('77777777-0000-0000-0000-000000000007', '66666666-0000-0000-0000-000000000006', 'hash-of-a-test-token', current_date + 14, now() + interval '21 days');
insert into advocate_responses (complaint_id, link_id, responder_name, response_text)
values ('66666666-0000-0000-0000-000000000006', '77777777-0000-0000-0000-000000000007', 'Test Advocate', 'My response.');
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from advocate_reply_links) <> 1 or (select count(*) from advocate_responses) <> 1 then raise exception 'FAIL: staff cannot read reply links or responses'; end if;
  begin
    insert into advocate_responses (complaint_id, link_id, responder_name, response_text)
    values ('66666666-0000-0000-0000-000000000006', '77777777-0000-0000-0000-000000000007', 'Officer', 'Forged');
    raise exception 'FAIL: staff wrote a response';
  exception when insufficient_privilege then null;
  end;
  update advocate_reply_links set revoked_at = now();
  if (select count(*) from advocate_reply_links where revoked_at is not null) <> 0 then raise exception 'FAIL: staff changed a link directly'; end if;
  raise notice 'PASS 29: staff read reply links and responses but cannot write them directly';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from advocate_reply_links) <> 0 or (select count(*) from advocate_responses) <> 0 then raise exception 'FAIL: complainant reads reply links or responses'; end if;
  raise notice 'PASS 30: complainants cannot read reply links or responses';
end $$;
reset role;

-- 31. Law explanations: signed-in users read them; nobody signed in writes them.
reset role;
set request.jwt.claim.sub = '';
insert into kb_documents (id, title, source_name, doc_type) values ('88888888-0000-0000-0000-000000000008', 'Test Act', 'Test', 'statute') on conflict do nothing;
insert into kb_chunks (id, document_id, section_label, content) values ('99999999-0000-0000-0000-000000000009', '88888888-0000-0000-0000-000000000008', 's.1', 'Test section.') on conflict do nothing;
insert into kb_explanations (chunk_id, lang, prompt_version, explanation) values ('99999999-0000-0000-0000-000000000009', 'sw', 'test', 'Maelezo.');
set role authenticated;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from kb_explanations) <> 1 then raise exception 'FAIL: signed-in user cannot read explanations'; end if;
  begin
    insert into kb_explanations (chunk_id, lang, prompt_version, explanation) values ('99999999-0000-0000-0000-000000000009', 'en', 'test', 'Forged.');
    raise exception 'FAIL: user wrote an explanation';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS 31: explanations are read-only for signed-in users';
end $$;
reset role;

-- 32. Staff messages: staff read every delivery record; a complainant reads only the messages shown
--     on their own complaint page (no phone numbers, no advocate messages); nobody writes directly.
reset role;
set request.jwt.claim.sub = '';
insert into outbound_messages (complaint_id, batch_id, recipient, channel, to_address, body, status) values
 ('44444444-0000-0000-0000-000000000001', gen_random_uuid(), 'complainant', 'dashboard', null, 'Update for B', 'sent'),
 ('44444444-0000-0000-0000-000000000001', gen_random_uuid(), 'complainant', 'sms', '+254712000000', 'SMS for B', 'sent'),
 ('44444444-0000-0000-0000-000000000001', gen_random_uuid(), 'advocate', 'email', 'adv@test', 'To the advocate', 'sent');
set role authenticated;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from outbound_messages) <> 3 then raise exception 'FAIL: staff cannot read delivery records'; end if;
  begin
    insert into outbound_messages (complaint_id, batch_id, recipient, channel, body, status) values ('44444444-0000-0000-0000-000000000001', gen_random_uuid(), 'complainant', 'dashboard', 'Forged', 'sent');
    raise exception 'FAIL: staff wrote a message record directly';
  exception when insufficient_privilege then null;
  end;
  raise notice 'PASS 32a: staff read delivery records but cannot write them directly';
end $$;
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  if (select count(*) from outbound_messages) <> 1 then raise exception 'FAIL: complainant sees % message rows, expected 1', (select count(*) from outbound_messages); end if;
  if exists (select 1 from outbound_messages where channel <> 'dashboard' or recipient <> 'complainant') then raise exception 'FAIL: complainant sees SMS or advocate rows'; end if;
  raise notice 'PASS 32b: complainants see only messages on their own complaint page';
end $$;
set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$ begin
  if (select count(*) from outbound_messages) <> 0 then raise exception 'FAIL: another complainant sees messages'; end if;
  raise notice 'PASS 32c: other complainants see none';
end $$;
reset role;

-- 33. Tamper-evident records: a receipt fixed at filing, chained events, and checks that notice a change.
reset role;
set request.jwt.claim.sub = '';
insert into complaints (id, structured_json, status, intake_channel, received_at, intake_by)
  values ('78787878-0000-0000-0000-000000000078', '{"issues_raised":["No receipt for the deposit"]}', 'submitted', 'email', now(), 'cccccccc-0000-0000-0000-000000000003');
do $$
declare
  v_ref text; v_receipt text; r record;
begin
  select reference_number, receipt_hash into v_ref, v_receipt from complaints where id = '78787878-0000-0000-0000-000000000078';
  if v_receipt is null or length(v_receipt) <> 64 then raise exception 'FAIL: no receipt on a filed complaint'; end if;
  select * into r from public.verify_receipt(v_ref, substr(v_receipt, 1, 16));
  if not (r.found and r.matches and r.unchanged) then raise exception 'FAIL: a genuine receipt does not verify'; end if;
  select * into r from public.verify_receipt(v_ref, 'deadbeefdeadbeef');
  if r.matches then raise exception 'FAIL: a wrong receipt code verifies'; end if;
  raise notice 'PASS 33a: filed complaints get a receipt that verifies, and a wrong code does not';
end $$;
do $$
declare r record;
begin
  insert into complaint_events (complaint_id, event_type, payload_json) values ('78787878-0000-0000-0000-000000000078', 'status_change', '{"to":"under_review"}');
  insert into complaint_events (complaint_id, event_type, payload_json) values ('78787878-0000-0000-0000-000000000078', 'info_request', '{"note":"Send the receipt"}');
  select * into r from public.verify_complaint_chain_internal('78787878-0000-0000-0000-000000000078');
  if not r.ok or r.events < 2 then raise exception 'FAIL: an intact event chain does not verify'; end if;
  begin
    update complaint_events set payload_json = '{"note":"edited"}' where complaint_id = '78787878-0000-0000-0000-000000000078' and event_type = 'info_request';
    raise exception 'FAIL: a recorded event was edited in place';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
  end;
  raise notice 'PASS 33b: events are chained and cannot be edited in place';
end $$;
-- Someone with full database access goes around the freeze: the check must notice.
alter table complaint_events disable trigger complaint_events_frozen;
update complaint_events set payload_json = '{"note":"edited behind our back"}' where complaint_id = '78787878-0000-0000-0000-000000000078' and event_type = 'info_request';
alter table complaint_events enable trigger complaint_events_frozen;
update complaints set structured_json = structured_json || '{"tampered":true}' where id = '78787878-0000-0000-0000-000000000078';
do $$
declare r record; v_ref text; v_receipt text;
begin
  select * into r from public.verify_complaint_chain_internal('78787878-0000-0000-0000-000000000078');
  if r.ok then raise exception 'FAIL: a changed event was not detected'; end if;
  select reference_number, receipt_hash into v_ref, v_receipt from complaints where id = '78787878-0000-0000-0000-000000000078';
  select * into r from public.verify_receipt(v_ref, substr(v_receipt, 1, 16));
  if r.unchanged or r.chain_ok then raise exception 'FAIL: a changed complaint still shows as unchanged'; end if;
  raise notice 'PASS 33c: changing a filed complaint or an event behind the app''s back is detected';
end $$;
do $$
declare r record;
begin
  insert into audit_log (action, object_type) values ('test_a', 'complaint'), ('test_b', 'complaint');
  select * into r from public.verify_audit_chain();
  if not r.ok then raise exception 'FAIL: intact audit chain does not verify'; end if;
  alter table audit_log disable trigger audit_log_frozen;
  update audit_log set action = 'forged' where action = 'test_a';
  alter table audit_log enable trigger audit_log_frozen;
  select * into r from public.verify_audit_chain();
  if r.ok then raise exception 'FAIL: a changed audit entry was not detected'; end if;
  raise notice 'PASS 33d: the audit log is chained and a change is detected';
end $$;
do $$
declare n int;
begin
  -- A complaint filed before receipts existed: clear its receipt behind the trigger's back.
  alter table complaints disable trigger complaints_zz_receipt;
  update complaints set receipt_hash = null where id = '78787878-0000-0000-0000-000000000078';
  alter table complaints enable trigger complaints_zz_receipt;
  update complaints set receipt_hash = public.complaint_receipt(reference_number, submitted_at, structured_json, shared_milestone_ids)
  where status <> 'draft' and receipt_hash is null;
  select count(*) into n from complaints where status <> 'draft' and receipt_hash is null;
  if n <> 0 then raise exception 'FAIL 33e: backfill left % filed complaints without a receipt', n; end if;
  if not (select receipt_hash = public.complaint_receipt(reference_number, submitted_at, structured_json, shared_milestone_ids) from complaints where id = '78787878-0000-0000-0000-000000000078') then
    raise exception 'FAIL 33e: backfilled receipt does not verify';
  end if;
  raise notice 'PASS 33e: complaints filed before receipts existed get one when backfilled';
end $$;
reset role;

-- 34. Deleting an account works, the person's id is cleared, and every chain still verifies (0014)
do $$
declare v_ok boolean; v_events boolean;
begin
  insert into auth.users (id, email, raw_user_meta_data) values ('dddddddd-0000-0000-0000-000000000034','gone@test','{"full_name":"Leaving officer"}');
  update profiles set role = 'officer' where id = 'dddddddd-0000-0000-0000-000000000034';
  -- its own complaint: earlier tests tamper with the others on purpose
  insert into complaints (id, intake_channel, intake_by, received_at, structured_json, status) values ('34343434-0000-0000-0000-000000000034','email','cccccccc-0000-0000-0000-000000000003', now(), '{"issues_raised":["x"]}', 'under_review');
  insert into audit_log (actor_id, action, object_type) values ('dddddddd-0000-0000-0000-000000000034', 'viewed', 'complaint');
  insert into complaint_events (complaint_id, actor_id, event_type, payload_json) values ('34343434-0000-0000-0000-000000000034','dddddddd-0000-0000-0000-000000000034','note','{"text":"before leaving"}');
  delete from auth.users where id = 'dddddddd-0000-0000-0000-000000000034';
  if exists (select 1 from complaint_events where actor_id = 'dddddddd-0000-0000-0000-000000000034') then raise exception 'FAIL 34: id not cleared'; end if;
  select ok into v_events from verify_complaint_chain_internal('34343434-0000-0000-0000-000000000034');
  if not v_events then raise exception 'FAIL 34: event chain broken by account deletion'; end if;
  raise notice 'PASS 34a: an account can be deleted and the event chain still verifies';
end $$;
do $$ begin
  begin
    update complaint_events set payload_json = '{"text":"edited"}', actor_id = null where complaint_id = '34343434-0000-0000-0000-000000000034';
    raise exception 'FAIL 34b: event changed while clearing the actor';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 34b: clearing the actor cannot be used to change an event';
  end;
end $$;

-- 35. Who may work a case
insert into auth.users (id, email, raw_user_meta_data) values
 ('eeeeeeee-0000-0000-0000-000000000035','o2@test','{"full_name":"Second officer"}'),
 ('eeeeeeee-0000-0000-0000-000000000036','s2@test','{"full_name":"Second supervisor"}');
update profiles set role='officer' where id='eeeeeeee-0000-0000-0000-000000000035';
update profiles set role='supervisor' where id='eeeeeeee-0000-0000-0000-000000000036';
insert into complaints (id, intake_channel, intake_by, received_at, structured_json, status, assigned_officer_id)
values ('35353535-0000-0000-0000-000000000035','email','cccccccc-0000-0000-0000-000000000003', now(), '{"issues_raised":["x"]}', 'under_review', 'cccccccc-0000-0000-0000-000000000003');
set role authenticated;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000035';
do $$ begin
  begin
    update complaints set status = 'resolved' where id = '35353535-0000-0000-0000-000000000035';
    raise exception 'FAIL 35a: an officer moved a colleague''s case';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 35a: an officer cannot move a case assigned to a colleague';
  end;
  begin
    insert into complaint_events (complaint_id, actor_id, event_type, payload_json) values ('35353535-0000-0000-0000-000000000035', auth.uid(), 'status_change', '{"to":"resolved"}');
    raise exception 'FAIL 35b: status event on a colleague''s case';
  exception when insufficient_privilege then raise notice 'PASS 35b: nor record a status event on it';
  end;
  insert into complaint_events (complaint_id, actor_id, event_type, payload_json) values ('35353535-0000-0000-0000-000000000035', auth.uid(), 'note', '{"text":"a colleague''s note"}');
  raise notice 'PASS 35c: but can add a note';
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
update complaints set status = 'resolved' where id = '35353535-0000-0000-0000-000000000035';
do $$ begin
  begin
    update complaints set status = 'under_review' where id = '35353535-0000-0000-0000-000000000035';
    raise exception 'FAIL 35d: an officer reopened a resolved case';
  exception when raise_exception then
    if sqlerrm like 'FAIL%' then raise; end if;
    raise notice 'PASS 35d: an officer cannot reopen a resolved case';
  end;
end $$;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000036';
update complaints set status = 'under_review' where id = '35353535-0000-0000-0000-000000000035';
do $$ begin
  if (select status from complaints where id = '35353535-0000-0000-0000-000000000035') <> 'under_review' then raise exception 'FAIL 35e: supervisor could not send it back'; end if;
  raise notice 'PASS 35e: a supervisor can send a resolved case back to review';
end $$;
reset role;

-- 36. Officer tools and the agent's record (0015)
insert into staff_letters (complaint_id, body, body_hash, verdict) values ('35353535-0000-0000-0000-000000000035','x','h','review');
insert into complaint_documents (complaint_id, file_name, file_type, size_bytes, sha256, storage_path) values ('35353535-0000-0000-0000-000000000035','r.pdf','application/pdf',10,'s','p');
insert into agent_runs (id, question, answer, made_by) values ('36363636-0000-0000-0000-000000000036','q','a','rules');
insert into staff_conflicts (staff_id, lsk_number) values ('eeeeeeee-0000-0000-0000-000000000035','DEMO/1');
set role authenticated;
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  if (select count(*) from staff_letters) + (select count(*) from complaint_documents) + (select count(*) from agent_runs) + (select count(*) from staff_profiles) + (select count(*) from office_rules) <> 0 then raise exception 'FAIL 36a: complainant sees staff tools'; end if;
  raise notice 'PASS 36a: a complainant sees none of the staff tools';
end $$;
set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
do $$ declare n int; begin
  if (select count(*) from complaint_documents) <> 1 then raise exception 'FAIL 36b: officer cannot see papers'; end if;
  if (select count(*) from agent_runs) <> 0 then raise exception 'FAIL 36b: officer sees the agent record'; end if;
  if (select count(*) from staff_conflicts) <> 0 then raise exception 'FAIL 36b: officer sees a colleague''s conflict'; end if;
  begin
    insert into office_rules (rule, readback) values ('{}', 'x');
    raise exception 'FAIL 36c: officer wrote an office rule';
  exception when insufficient_privilege then null; end;
  update staff_letters set status = 'approved';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL 36c: officer approved a letter'; end if;
  raise notice 'PASS 36b: an officer reads papers, not the agent''s record or a colleague''s conflicts';
  raise notice 'PASS 36c: an officer cannot write office rules or approve a letter';
end $$;
set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000036';
do $$ declare n int; begin
  insert into office_rules (rule, readback) values ('{}', 'x');
  insert into staff_leave (staff_id, from_date, to_date) values ('cccccccc-0000-0000-0000-000000000003','2027-01-04','2027-01-08');
  if (select count(*) from agent_runs) <> 1 or (select count(*) from staff_conflicts) <> 1 then raise exception 'FAIL 36d: supervisor cannot read'; end if;
  update agent_proposals set status = 'approved';
  begin
    insert into agent_proposals (run_id, kind, title, payload) values ('36363636-0000-0000-0000-000000000036','reassign','x','{}');
    raise exception 'FAIL 36e: a proposal was written directly';
  exception when insufficient_privilege then null; end;
  raise notice 'PASS 36d: a supervisor keeps rules and leave, and reads the agent''s record';
  raise notice 'PASS 36e: proposals can only be written by the server';
end $$;
reset role;
