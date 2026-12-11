#!/usr/bin/env bash
# Local check: create a throwaway database "hk", apply migrations, run access tests.
# Needs local Postgres 16 with pgvector. Usage: sudo bash supabase/tests/run-local.sh
set -e
su postgres -c "dropdb --if-exists hk; createdb hk"
D="$(cd "$(dirname "$0")/.." && pwd)"   # the supabase/ folder, wherever the project lives
su postgres -c "psql -v ON_ERROR_STOP=1 -q -d hk -c 'create extension if not exists pgcrypto'" 
su postgres -c "psql -v ON_ERROR_STOP=1 -q -d hk -f $D/tests/local_stub.sql"
for f in $D/migrations/*.sql; do echo "== $f"; su postgres -c "psql -v ON_ERROR_STOP=1 -q -d hk -f $f"; done
su postgres -c "psql -q -d hk -c 'grant all on all tables in schema public to authenticated, service_role; grant all on all sequences in schema public to authenticated, service_role; grant all on all tables in schema storage to authenticated'"
su postgres -c "psql -v ON_ERROR_STOP=1 -q -d hk -f $D/tests/rls_test.sql"
