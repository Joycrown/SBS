import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './database.types';

/**
 * The schema name must be given explicitly. Without it the client's own default resolves through
 * `__InternalSupabase`, and every table's row type collapses to `never`.
 */
export type Client = SupabaseClient<Database, 'public', 'public'>;
export type Tables = Database['public']['Tables'];
export type Row<T extends keyof Tables> = Tables[T]['Row'];
export type Insert<T extends keyof Tables> = Tables[T]['Insert'];
export type Update<T extends keyof Tables> = Tables[T]['Update'];

/**
 * RLS returns an empty result rather than an error when a policy denies a read, so a query that
 * finds nothing is indistinguishable from one that was refused. Callers that need the difference
 * must check permission separately; this only surfaces genuine failures.
 */
export function unwrap<Result extends { data: unknown; error: PostgrestError | null }>(
  result: Result,
  context: string,
): NonNullable<Result['data']> {
  if (result.error !== null) {
    throw new RepositoryError(context, result.error);
  }
  if (result.data === null || result.data === undefined) {
    throw new RepositoryError(context, { message: 'No data returned' });
  }
  return result.data as NonNullable<Result['data']>;
}

/**
 * Inferring from `{ data: T | null }` makes TypeScript resolve `T` against the nullable data type
 * and collapse the result to `never`. Taking the whole result as the type parameter and reading
 * `Result['data']` back out keeps the row type intact.
 */
export function unwrapMaybe<Result extends { data: unknown; error: PostgrestError | null }>(
  result: Result,
  context: string,
): Result['data'] {
  if (result.error !== null) {
    // A single-row query that matches nothing is a legitimate null, not a failure.
    if (result.error.code === 'PGRST116') return null as Result['data'];
    throw new RepositoryError(context, result.error);
  }
  return result.data;
}

/**
 * Narrows an embedded row from a PostgREST join.
 *
 * `select('*, categories!inner(*)')` types the embed as a union that includes an error shape, and
 * casting it with `as never` makes TypeScript infer backwards and collapse unrelated queries in
 * the same module to `never`. This asserts the row shape without touching inference elsewhere.
 */
export function embedded<T>(value: unknown): T {
  return value as T;
}

export class RepositoryError extends Error {
  readonly code: string | undefined;
  readonly hint: string | undefined;
  /** The database's own words, kept for diagnosis but never shown to a user. */
  readonly detail: string;

  constructor(context: string, cause: { message: string; code?: string; hint?: string | null }) {
    super(`${context}: ${friendly(cause)}`);
    this.name = 'RepositoryError';
    this.code = cause.code;
    this.hint = cause.hint ?? undefined;
    this.detail = cause.message;
  }
}

/**
 * Every rule the database enforces, in the words the person who hit it needs.
 *
 * Keyed on the constraint name from the schema, which is what Postgres puts in the message. Ordered
 * most specific first: `class_assignments_profile_id_school_year_id_key` has to be tested before a
 * looser `class_assignments` prefix would match it.
 */
const CONSTRAINT_MESSAGES: ReadonlyArray<[string, string]> = [
  ['register_absent_scores_zero', 'An absent student cannot carry participation or classwork marks.'],
  ['register_participation_range', 'Participation must be between 0 and 20.'],
  ['register_classwork_range', 'Classwork must be between 0 and 15.'],
  ['register_entries_class_session_id_student_id_key', 'That student is already marked for this Sunday.'],
  ['school_years_single_active', 'Another school year is already active. Close it first.'],
  ['school_years_label_key', 'A school year with that name already exists.'],
  ['school_year_dates_ordered', 'A school year has to end after it begins.'],
  ['quarter_dates_ordered', 'A quarter has to end after it begins.'],
  ['quarter_lesson_count_range', 'A quarter must have 12 or 13 lessons.'],
  ['quarters_school_year_id_ordinal_key', 'That quarter already exists for this year.'],
  ['enrollments_one_open_per_year', 'That student already has an open enrolment this year.'],
  ['enrollment_dates_ordered', 'An enrolment cannot end before it begins.'],
  ['class_assignments_profile_id_school_year_id_key', 'That person is already assigned to a class this year.'],
  ['classes_school_year_id_category_id_name_key', 'A class with that name already exists in this category.'],
  ['class_capacity_positive', 'A class must have room for at least one student.'],
  ['class_sessions_class_id_session_date_key', 'That Sunday is already on this class calendar.'],
  ['students_student_code_key', 'That student code is already in use.'],
  ['student_code', 'A student code is issued once and cannot be changed.'],
  ['student_dob_day_range', 'That day of the month is not valid.'],
  ['student_dob_month_range', 'That month is not valid.'],
  ['student_dob_year_range', 'That year of birth is not valid.'],
  ['student_dob_day_month_together', 'Give both a day and a month of birth, or neither.'],
  ['student_full_name_not_blank', 'A student needs a name.'],
  ['profiles_phone_key', 'That phone number already belongs to someone on the workforce.'],
  ['profiles_email_key', 'That email address already belongs to someone on the workforce.'],
  ['profiles_auth_user_id_key', 'That sign-in account is already linked to another person.'],
  ['profile_phone_not_blank', 'A workforce member needs a phone number — it is how they sign in.'],
  ['profile_full_name_not_blank', 'A workforce member needs a name.'],
  ['pass_requests_prep_session_id_profile_id_key', 'That person already has a pass for this Thursday.'],
  ['pass_request_grant_not_consumed', 'A granted pass does not spend an allowance.'],
  ['prep_attendance_prep_session_id_profile_id_key', 'That person is already marked for this Thursday.'],
  ['prep_attendance_minutes_non_negative', 'Minutes present cannot be negative.'],
  ['prep_sessions_session_date_key', 'A prep session already exists on that date.'],
  ['sunday_attendance_profile_id_session_date_key', 'That person is already marked for that Sunday.'],
  ['visitor_attendance_visitor_id_class_session_id_key', 'That visitor is already marked for this Sunday.'],
  ['visitor_full_name_not_blank', 'A visitor needs a name.'],
  ['invitations_token_hash_key', 'That invitation has already been issued.'],
  ['invitation_claimed_at_present', 'A claimed invitation must record when it was claimed.'],
  ['offering_non_negative', 'Offering cannot be negative.'],
  ['school_year_allowances_non_negative', 'Allowances cannot be negative.'],
  ['categories_code_key', 'That category already exists.'],
];

/**
 * Turns a database failure into something the person in front of the screen can act on.
 *
 * An unrecognised failure gets a generic message rather than the Postgres text. Leaking
 * `duplicate key value violates unique constraint "profiles_email_key"` tells a workforce member
 * nothing and exposes the schema; the original is still on `RepositoryError.detail` for a developer.
 */
function friendly(cause: { message: string; code?: string }): string {
  switch (cause.code) {
    case '23505':
    case '23514':
    case '23502': {
      const match = CONSTRAINT_MESSAGES.find(([name]) => cause.message.includes(name));
      if (match !== undefined) return match[1];

      /*
       * A message raised by one of our own triggers is already written for the reader, so it is
       * passed through rather than replaced.
       *
       * Recognised by having no constraint name in it: Postgres phrases its own violations as
       * `duplicate key value violates unique constraint "..."`, which is what the generic wording
       * below exists to hide. A trigger that says "A student named X is already enrolled in Y"
       * would otherwise be reduced to "that change conflicts with a record that already exists",
       * losing the one detail that lets someone act.
       */
      if (cause.code === '23505' && !cause.message.includes('violates unique constraint')) {
        return cause.message;
      }

      // A not-null violation names the column, which is worth saying.
      if (cause.code === '23502') return 'Something required was left blank.';
      return 'That change conflicts with a record that already exists.';
    }
    case '23503':
      return 'That record refers to something that no longer exists.';
    case '42501':
      return 'You do not have permission to make that change.';
    case '22P02':
      return 'One of those values is not in a form the database accepts.';
    case '57014':
      return 'That took too long and was stopped. Try a narrower range.';
    case 'PGRST301':
      return 'Your session has expired. Sign in again.';
    default:
      // Supabase's own messages are written for people; Postgres internals are not, and those all
      // carry a code handled above.
      return cause.message;
  }
}
