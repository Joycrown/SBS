#!/usr/bin/env bash
# Applies every migration to a throwaway Postgres and runs the RLS proof.
#
#   ./supabase/tests/run-rls-tests.sh
#
# Needs Docker. Exits non-zero if any policy assertion fails, so CI can gate on it.

set -euo pipefail

CONTAINER=sbs-rls-test
PASSWORD=sbs-test
PORT=55432
URL="postgresql://postgres:${PASSWORD}@localhost:${PORT}/postgres"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

cleanup
echo "Starting Postgres..."
docker run -d --name "$CONTAINER" \
  -e POSTGRES_PASSWORD="$PASSWORD" \
  -p "${PORT}:5432" \
  postgres:16-alpine >/dev/null

echo "Waiting for it to accept connections..."
for _ in $(seq 1 40); do
  if docker exec "$CONTAINER" pg_isready -U postgres >/dev/null 2>&1; then break; fi
  sleep 1
done

# Supabase provides auth.uid() and the authenticated role; stub both so the policies run
# unchanged against plain Postgres.
docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
create schema if not exists auth;

create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(
    current_setting('request.jwt.claims', true)::json ->> 'sub',
    ''
  )::uuid;
$$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated;
  end if;
end;
$$;

grant usage on schema public to authenticated;
SQL

for file in supabase/migrations/*.sql; do
  echo "Applying $(basename "$file")..."
  docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 < "$file" >/dev/null
done

# Policies are checked for the authenticated role, so it needs table privileges to reach them.
docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
SQL

echo "Running RLS assertions..."
docker exec -i "$CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 < supabase/tests/rls.test.sql

echo
echo "RLS proof passed."
