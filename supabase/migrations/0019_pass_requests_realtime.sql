-- Publishes pass_requests so the sidebar badge can follow the queue.
--
-- A realtime subscription connects and stays silent when the table is not published: the channel
-- reports itself as joined, no error is raised anywhere, and the count simply never moves. Adding
-- the table is what makes the difference between a live badge and one that is only ever right on
-- first load.
--
-- Only this table. Replication carries a cost per change, and nothing else in the app needs to know
-- about a row the instant it is written.

alter publication supabase_realtime add table pass_requests;

comment on table pass_requests is
  'One row per worker per Thursday they attend online. A worker inserts it as requested; a Super '
  'Admin approves it. Published to supabase_realtime so the pending count can be watched live.';
