-- 0011: consensus voting for triage. The AI picks the category several times (TRIAGE_VOTES,
-- default 3) and the majority wins; these columns keep how the runs voted and the share that
-- agreed, which the officer sees as the category's confidence. Older rows stay null.
-- Safe to run more than once.

alter table triage_results add column if not exists category_votes jsonb;
alter table triage_results add column if not exists category_agreement real;

alter table triage_results drop constraint if exists triage_results_category_agreement_range;
alter table triage_results add constraint triage_results_category_agreement_range
  check (category_agreement is null or (category_agreement >= 0 and category_agreement <= 1));
