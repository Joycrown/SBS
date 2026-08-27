-- Raw join and leave events from LiveKit.
--
-- prep_attendance.minutes_present is a derived total. Keeping the events it came from means a
-- reconnection can be reconciled correctly, and a disputed absence can be explained from the
-- record rather than argued about.

create type presence_event_kind as enum ('joined', 'left');

create table prep_presence_events (
  id bigserial primary key,
  prep_session_id uuid not null references prep_sessions (id) on delete cascade,
  profile_id uuid not null references profiles (id) on delete cascade,
  kind presence_event_kind not null,
  occurred_at timestamptz not null,
  created_at timestamptz not null default now(),
  -- LiveKit may deliver the same webhook more than once; the same event twice is one event.
  unique (prep_session_id, profile_id, kind, occurred_at)
);

create index prep_presence_events_lookup_idx
  on prep_presence_events (prep_session_id, profile_id, occurred_at);

alter table prep_presence_events enable row level security;

-- A worker may read their own history so an absence can be explained; nobody writes from a
-- client. Rows are inserted by the webhook route using the service role.
create policy prep_presence_events_read on prep_presence_events
  for select to authenticated
  using (is_super_admin() or profile_id = current_profile_id());
