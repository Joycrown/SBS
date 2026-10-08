/**
 * Whether this deployment lets the class workforce mark any Sunday at any time.
 *
 * For testing. Under the real rule a register is open for a few hours on Sunday morning, which
 * leaves local and staging with nothing to try for the rest of the week. With
 * `NEXT_PUBLIC_OPEN_MARKING=true` every Sunday stays open — past, present and future.
 *
 * Never in production, whatever the variable says: a flag left on there would let a class rewrite
 * a Sunday that should be closed. The database has the matching switch, `marking_policy`, set by
 * scripts/open-marking.mjs, which refuses production too.
 *
 * Read from `process.env` by literal name, because Next inlines NEXT_PUBLIC_* only where it sees the
 * full name.
 */
export function isOpenMarking(): boolean {
  if (process.env.NEXT_PUBLIC_ENVIRONMENT === 'production') return false;
  return process.env.NEXT_PUBLIC_OPEN_MARKING === 'true';
}
