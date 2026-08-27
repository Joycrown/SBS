-- first_seen_on was added and backfilled in 0002 but never constrained, so the column stayed
-- nullable. Every visitor is captured on a specific Sunday, and the register orders visitors by
-- it, so a null has no meaning and the generated types were right to reject it.

update visitors
set first_seen_on = created_at::date
where first_seen_on is null;

alter table visitors
  alter column first_seen_on set not null;
