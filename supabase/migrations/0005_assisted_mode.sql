-- Huduma Centre assisted mode: a desk officer fills in a case with the person present.
-- Stores who helped, where, and that the privacy and not-legal-advice statements were read aloud.
alter table cases add column if not exists assisted_json jsonb;
comment on column cases.assisted_json is
  'Assisted intake: {"centre": text, "desk_officer": text, "read_aloud_consent": true, "at": timestamptz}. Null when self-service.';
