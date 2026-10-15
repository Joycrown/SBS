-- Why an enrolment ended, when the student was moved into another class in the same category.
--
-- Moving a student was previously only possible as part of a reshuffle, so there was no reason to
-- name it. A class can now be archived only once it is empty, which makes moving one student at a
-- time an everyday step, and recording it as `removed` would read on their history as though they
-- had been taken off the register.
--
-- Its own file because a new enum value cannot be used in the transaction that adds it.

alter type enrollment_end_reason add value if not exists 'moved_class';
