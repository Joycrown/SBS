import type { PostgrestError } from '@supabase/supabase-js';
import { isSunday, prepDateForSunday, quarterSundays } from '@/lib/domain/calendar';
import { recalculateQuarters, yearEndFrom } from '@/lib/domain/quarterEdit';
import { sessionScore } from '@/lib/domain/scoring';
import { planSchoolYear } from '@/lib/domain/schoolYearPlan';
import type {
  AttendanceStatus,
  Class,
  DateOnly,
  SchoolYear,
  SchoolYearStatus,
  Student,
  Uuid,
} from '@/lib/data/types';
import type {
  ActivatedYear,
  AdminOverview,
  ArchivedClassRow,
  ClassStudentRow,
  ClassSundayActivity,
  ClassYearLink,
  CommitReshuffleInput,
  CreateClassInput,
  CreateSchoolYearInput,
  FrequentAbsenceRow,
  OfferingSummaryRow,
  QuarterReportRow,
  QuarterUsage,
  RegisterGrid,
  ReshuffleCandidateRow,
  ScoreRanking,
  UpdateClassInput,
  VisitorByClassRow,
  WorkforceReportRow,
} from '@/lib/data/repository';
import {
  toCategory,
  toClass,
  toClassSession,
  toEnrollment,
  toPrepSession,
  toProfile,
  toQuarter,
  toRegisterEntry,
  toSchoolYear,
  toStudent,
} from '@/lib/supabase/mappers';
import { embedded, unwrap, unwrapMaybe, type Client, type Row } from '@/lib/supabase/typed';
import { isFrequentlyAbsent } from '@/lib/domain/absence';
import {
  getActiveSchoolYear,
  getCurrentQuarter,
  listCategories,
  listQuarters,
  listSchoolYears,
} from './core';
import {
  CONVERSION_THRESHOLD,
  invalidateReferenceCache,
  readAll,
  requireActiveYearId,
  today,
} from './shared';

export async function updateYearAllowances(
  client: Client,
  schoolYearId: Uuid,
  freeThursdayAllowance: number,
  weeklyGrantAllowance: number,
): Promise<SchoolYear> {
  if (freeThursdayAllowance < 0 || weeklyGrantAllowance < 0) {
    throw new Error('Allowances cannot be negative.');
  }

  const row = unwrap(
    await client
      .from('school_years')
      .update({
        free_thursday_allowance: freeThursdayAllowance,
        weekly_grant_allowance: weeklyGrantAllowance,
      })
      .eq('id', schoolYearId)
      .select('*')
      .single(),
    'Saving the allowances',
  );

  invalidateReferenceCache(client);
  return toSchoolYear(row);
}

/**
 * Opens the next year as a draft: the year, its quarters, and every Sunday and Thursday.
 *
 * Created as a draft rather than active because only one year may be active at a time and the
 * current one has to be closed first. Classes are not created here: they are carried over from the
 * outgoing year when this one is activated, so a class archived in the meantime is not brought along.
 */
export async function createSchoolYear(
  client: Client,
  input: CreateSchoolYearInput,
): Promise<SchoolYear> {
  if (!isSunday(input.firstSunday)) {
    throw new Error('A school year has to begin on a Sunday.');
  }
  if (input.freeThursdayAllowance < 0 || input.weeklyGrantAllowance < 0) {
    throw new Error('Allowances cannot be negative.');
  }

  const plan = planSchoolYear(input.firstSunday, input.lessonCounts);

  const year = unwrap(
    await client
      .from('school_years')
      .insert({
        label: input.label,
        starts_on: plan.startsOn,
        ends_on: plan.endsOn,
        status: 'draft',
        free_thursday_allowance: input.freeThursdayAllowance,
        weekly_grant_allowance: input.weeklyGrantAllowance,
      })
      .select('*')
      .single(),
    'Creating the school year',
  );

  const quarters = unwrap(
    await client
      .from('quarters')
      .insert(
        plan.quarters.map((quarter) => ({
          school_year_id: year.id,
          ordinal: quarter.ordinal,
          label: quarter.label,
          starts_on: quarter.startsOn,
          ends_on: quarter.endsOn,
          lesson_count: quarter.lessonCount,
        })),
      )
      .select('id, ordinal'),
    'Creating the quarters',
  );

  const quarterId = new Map(quarters.map((row) => [row.ordinal, row.id]));

  unwrap(
    await client
      .from('prep_sessions')
      .insert(
        plan.thursdays.map((thursday) => ({
          school_year_id: year.id,
          quarter_id: quarterId.get(thursday.ordinal) ?? null,
          session_date: thursday.date,
          mode: 'physical' as const,
        })),
      )
      .select('id'),
    'Creating the Thursday calendar',
  );

  invalidateReferenceCache(client);
  return toSchoolYear(year);
}

export async function renameSchoolYear(
  client: Client,
  schoolYearId: Uuid,
  label: string,
): Promise<SchoolYear> {
  const trimmed = label.trim();
  if (trimmed === '') throw new Error('A school year needs a name.');

  const row = unwrap(
    await client
      .from('school_years')
      .update({ label: trimmed })
      .eq('id', schoolYearId)
      .select('*')
      .single(),
    'Renaming the school year',
  );

  invalidateReferenceCache(client);
  return toSchoolYear(row);
}

/**
 * Quarters with the count of Sundays that already carry something.
 *
 * A register entry or an offering both count: either makes a Sunday a record of what happened, and
 * moving it would strand that record on a date the class no longer meets.
 */
export async function listQuarterUsage(
  client: Client,
  schoolYearId: Uuid,
): Promise<QuarterUsage[]> {
  /*
   * Each quarter with its Sundays nested inside, and each Sunday's marks counted rather than listed.
   *
   * This used to read the quarters, then every Sunday of the year as rows with an id for each mark
   * in them: two round trips, the id of every mark the year had taken downloaded only to see whether
   * there were any, and a year of Sundays across the school past the API's 1,000-row limit — so
   * later Sundays went missing and a quarter could look unrecorded when it was not.
   */
  const quarters = unwrap(
    await client
      .from('quarters')
      .select('*, class_sessions(offering_amount, register_entries(count))')
      .eq('school_year_id', schoolYearId)
      .order('ordinal'),
    'Loading quarters',
  );

  return quarters.map((quarter) => ({
    quarter: toQuarter(quarter),
    recordedSessions: embedded<
      Array<{ offering_amount: number | string | null; register_entries: Array<{ count: number }> }>
    >(quarter.class_sessions).filter(
      (session) =>
        session.offering_amount !== null || (session.register_entries[0]?.count ?? 0) > 0,
    ).length,
  }));
}

/**
 * Changes how many lessons each quarter holds and rewrites the calendar from there.
 *
 * A quarter's length decides where the next one begins, so shortening one pulls every later quarter
 * earlier. Only quarters that actually move are rewritten, and only their unrecorded Sundays are
 * replaced — an untouched quarter keeps its existing session rows and their ids.
 */
export async function setQuarterLessonCounts(
  client: Client,
  schoolYearId: Uuid,
  counts: ReadonlyArray<{ quarterId: Uuid; lessonCount: 12 | 13 }>,
  firstSunday?: DateOnly,
  discardRecords = false,
): Promise<{ movedQuarters: number; sundaysRebuilt: number; recordsDiscarded: number }> {
  const year = unwrapMaybe(
    await client.from('school_years').select('starts_on').eq('id', schoolYearId).maybeSingle(),
    'Loading the school year',
  );
  if (year === null) throw new Error('That school year could not be found.');

  // A new start date moves the whole calendar; without one the year keeps the date it has.
  const start = firstSunday ?? year.starts_on;
  if (!isSunday(start)) {
    throw new Error('A school year has to start on a Sunday.');
  }

  const usage = await listQuarterUsage(client, schoolYearId);
  const requested = new Map(counts.map((entry) => [entry.quarterId, entry.lessonCount]));

  const shapes = usage.map((entry) => ({
    ordinal: entry.quarter.ordinal,
    lessonCount: requested.get(entry.quarter.id) ?? entry.quarter.lessonCount,
    startsOn: entry.quarter.startsOn,
  }));

  const planned = recalculateQuarters({ firstSunday: start, quarters: shapes });

  // Quarter ids whose dates or length actually change, so only those are cleared and rebuilt. An
  // untouched quarter keeps its session rows, their ids, and whatever is recorded against them.
  const movingQuarterIds = planned
    .map((quarter, index) => {
      const existing = usage[index];
      if (existing === undefined) return null;

      const changed =
        quarter.moved ||
        quarter.lessonCount !== existing.quarter.lessonCount ||
        quarter.endsOn !== existing.quarter.endsOn;

      return changed ? existing.quarter.id : null;
    })
    .filter((id): id is Uuid => id !== null);

  // Refused before anything is written: a partial rewrite would leave the calendar inconsistent.
  //
  // `discardRecords` is the deliberate way past this, for correcting a year set up on the wrong
  // date before it has really begun. It throws away marks, offerings and visitor attendance on the
  // moving Sundays — which is the only honest option, since those records describe a date the
  // class will no longer meet and cannot be carried to a different one.
  if (!discardRecords) {
    for (const [index, quarter] of planned.entries()) {
      const existing = usage[index];
      if (existing === undefined) continue;

      const changed =
        quarter.moved ||
        quarter.lessonCount !== existing.quarter.lessonCount ||
        quarter.endsOn !== existing.quarter.endsOn;

      if (changed && existing.recordedSessions > 0) {
        throw new Error(
          `${existing.quarter.label} already has ${existing.recordedSessions} recorded ${
            existing.recordedSessions === 1 ? 'Sunday' : 'Sundays'
          }, so its dates cannot change.`,
        );
      }
    }
  }

  // Everything recorded against the quarters about to move, cleared first so the session rows can
  // then be deleted. Counted for the confirmation the caller reports back.
  let recordsDiscarded = 0;

  if (discardRecords && movingQuarterIds.length > 0) {
    const sessionIds = unwrap(
      await client.from('class_sessions').select('id').in('quarter_id', movingQuarterIds),
      'Loading the Sundays being rebuilt',
    ).map((row) => row.id);

    if (sessionIds.length > 0) {
      const [entries, visitorMarks] = await Promise.all([
        client.from('register_entries').delete().in('class_session_id', sessionIds).select('id'),
        client.from('visitor_attendance').delete().in('class_session_id', sessionIds).select('id'),
      ]);

      recordsDiscarded =
        unwrap(entries, 'Clearing the register').length +
        unwrap(visitorMarks, 'Clearing visitor attendance').length;

      // Offerings live on the session row itself, which is deleted below when the quarter is
      // rebuilt — but a quarter can move without every session being replaced, so clear them here.
      unwrap(
        await client
          .from('class_sessions')
          .update({ offering_amount: null })
          .in('id', sessionIds)
          .not('offering_amount', 'is', null)
          .select('id'),
        'Clearing offerings',
      );
    }
  }

  const classIds = unwrap(
    await client.from('classes').select('id').eq('school_year_id', schoolYearId),
    'Loading classes',
  ).map((row) => row.id);

  let movedQuarters = 0;
  let sundaysRebuilt = 0;

  /*
   * Every moving quarter's Sundays go first, before any are written back.
   *
   * Clearing and rebuilding one quarter at a time collides as soon as the year shifts later:
   * `class_sessions` is unique on (class_id, session_date), and Quarter 1's new dates land on
   * Sundays that Quarter 2 still holds because its turn has not come. The insert then fails with
   * "That Sunday is already on this class calendar" — halfway through, leaving the calendar in the
   * state this loop was meant to fix.
   */
  if (movingQuarterIds.length > 0) {
    unwrap(
      await client.from('class_sessions').delete().in('quarter_id', movingQuarterIds).select('id'),
      'Clearing the old calendar',
    );
  }

  /*
   * The Thursdays go first too, and for a sharper reason: `prep_sessions` is unique on
   * session_date alone, school-wide. A Thursday can exist once in the whole table, so a date
   * Quarter 1 is moving onto blocks the insert even when it belongs to a quarter that is not
   * moving at all.
   *
   * A Thursday that already carries attendance is kept, whatever else moves — that row is a record
   * of who was present, and it cannot be rebuilt from dates. So is a class a Super Admin made online
   * for everyone or added on another day: that was a decision about a particular date, and
   * rebuilding from the Sundays would silently undo it.
   */
  const keptThursdays = new Set<DateOnly>();

  if (movingQuarterIds.length > 0) {
    const prepRows = unwrap(
      await client
        .from('prep_sessions')
        .select('id, session_date, mode, prep_attendance(id)')
        .in('quarter_id', movingQuarterIds),
      'Loading the Thursdays',
    );

    const removable: Uuid[] = [];
    for (const row of prepRows) {
      if (
        row.mode !== 'physical' ||
        embedded<Array<{ id: Uuid }>>(row.prep_attendance).length > 0
      ) {
        keptThursdays.add(row.session_date);
      } else {
        removable.push(row.id);
      }
    }

    if (removable.length > 0) {
      unwrap(
        await client.from('prep_sessions').delete().in('id', removable).select('id'),
        'Clearing the old Thursdays',
      );
    }
  }

  for (const [index, quarter] of planned.entries()) {
    const existing = usage[index];
    if (existing === undefined) continue;

    const unchanged =
      !quarter.moved &&
      quarter.lessonCount === existing.quarter.lessonCount &&
      quarter.endsOn === existing.quarter.endsOn;
    if (unchanged) continue;

    movedQuarters += 1;

    unwrap(
      await client
        .from('quarters')
        .update({
          lesson_count: quarter.lessonCount,
          starts_on: quarter.startsOn,
          ends_on: quarter.endsOn,
        })
        .eq('id', existing.quarter.id)
        .select('id')
        .single(),
      `Saving ${existing.quarter.label}`,
    );

    // The old Sundays are already gone, cleared for every moving quarter before this loop began.
    if (classIds.length === 0) continue;

    const rows = quarter.sundays.flatMap((sunday, week) =>
      classIds.map((classId) => ({
        class_id: classId,
        quarter_id: existing.quarter.id,
        session_date: sunday,
        week_ordinal: week + 1,
      })),
    );

    unwrap(
      await client.from('class_sessions').insert(rows).select('id'),
      'Rebuilding the calendar',
    );
    sundaysRebuilt += quarter.sundays.length;

    // The Thursdays hang off the Sundays, so they move with them. The old ones are already gone,
    // cleared for every moving quarter before this loop; `keptThursdays` holds the dates that
    // survived because they carry attendance.
    const thursdays = quarter.sundays
      .map((sunday) => prepDateForSunday(sunday))
      .filter((date) => !keptThursdays.has(date));

    if (thursdays.length > 0) {
      unwrap(
        await client
          .from('prep_sessions')
          .insert(
            thursdays.map((date) => ({
              school_year_id: schoolYearId,
              quarter_id: existing.quarter.id,
              session_date: date,
              mode: 'physical' as const,
            })),
          )
          .select('id'),
        'Rebuilding the Thursdays',
      );
    }
  }

  // The year starts where its first quarter does and ends where its last one does. `starts_on` is
  // written too, or a corrected start date would move every quarter while the year itself still
  // claimed the old one.
  const lastEnd = yearEndFrom(planned);
  const startChanged = start !== year.starts_on;

  if (lastEnd !== null && (movedQuarters > 0 || startChanged)) {
    unwrap(
      await client
        .from('school_years')
        .update({ starts_on: start, ends_on: lastEnd })
        .eq('id', schoolYearId)
        .select('id')
        .single(),
      'Saving the school year dates',
    );
  }

  invalidateReferenceCache(client);
  return { movedQuarters, sundaysRebuilt, recordsDiscarded };
}

/**
 * Closes the active year and activates this one.
 *
 * Every class that is not archived is carried into the new year first, with its Sundays. Then every
 * open enrolment in the outgoing year is ended with `year_ended`, so the reshuffle starts from a
 * clean slate and last year's class stays on each student's record. The order matters: only one
 * year may be active, enforced by a partial unique index, so the old one must close first.
 */
export async function activateSchoolYear(
  client: Client,
  schoolYearId: Uuid,
): Promise<ActivatedYear> {
  const target = unwrapMaybe(
    await client.from('school_years').select('*').eq('id', schoolYearId).maybeSingle(),
    'Loading the school year',
  );
  if (target === null) throw new Error('That school year could not be found.');
  if (target.status === 'active') return { year: toSchoolYear(target), carriedClasses: 0 };
  if (target.status === 'closed') {
    throw new Error('A closed year cannot be reopened.');
  }

  const current = unwrapMaybe(
    await client.from('school_years').select('id, ends_on').eq('status', 'active').maybeSingle(),
    'Loading the active school year',
  );

  // Carried before anything closes. If copying fails part way, the outgoing year is still the active
  // one, and trying again picks up where it stopped rather than leaving a new year with no classes.
  const carriedClasses =
    current === null ? 0 : await carryClassesForward(client, current.id, schoolYearId);

  if (current !== null) {
    unwrap(
      await client
        .from('enrollments')
        .update({ ended_on: current.ends_on, end_reason: 'year_ended' })
        .eq('school_year_id', current.id)
        .is('ended_on', null)
        .select('id'),
      'Closing enrolments',
    );

    unwrap(
      await client
        .from('school_years')
        .update({ status: 'closed' })
        .eq('id', current.id)
        .select('id')
        .single(),
      'Closing the school year',
    );
  }

  const activated = unwrap(
    await client
      .from('school_years')
      .update({ status: 'active' })
      .eq('id', schoolYearId)
      .select('*')
      .single(),
    'Activating the school year',
  );

  // Which year is active is the most cached read in the app, so this must clear immediately rather
  // than let open tabs keep the closed year for the rest of the TTL.
  invalidateReferenceCache(client);
  return { year: toSchoolYear(activated), carriedClasses };
}

/**
 * Copies every class that is not archived from one year into the next, each linked to the class it
 * came from, with the new year's Sundays on its calendar. Returns how many were carried.
 *
 * Name, category and capacity come along; workforce do not, since they are assigned fresh each year.
 *
 * Safe to run again. A class already carried is skipped, and a class the new year already holds
 * under the same name and category — opened by hand, or by the setup script — is linked rather than
 * duplicated. Sundays are added only where missing, so a run that stopped part way is completed.
 */
async function carryClassesForward(
  client: Client,
  fromYearId: Uuid,
  toYearId: Uuid,
): Promise<number> {
  const [outgoingResult, incomingResult] = await Promise.all([
    client
      .from('classes')
      .select('id, category_id, name, capacity')
      .eq('school_year_id', fromYearId)
      .eq('is_archived', false),
    client
      .from('classes')
      .select('id, category_id, name, carried_from_class_id')
      .eq('school_year_id', toYearId),
  ]);

  const outgoing = unwrap(outgoingResult, 'Loading the classes to carry over');
  const incoming = unwrap(incomingResult, 'Loading the new year classes');

  const carriedTo = new Map<Uuid, Uuid>();
  const unlinked = new Map<string, Uuid>();
  for (const row of incoming) {
    if (row.carried_from_class_id === null) unlinked.set(`${row.category_id}:${row.name}`, row.id);
    else carriedTo.set(row.carried_from_class_id, row.id);
  }

  const links: Array<{ id: Uuid; from: Uuid }> = [];
  const inserts = outgoing.flatMap((cls) => {
    if (carriedTo.has(cls.id)) return [];

    const key = `${cls.category_id}:${cls.name}`;
    const sameName = unlinked.get(key);
    if (sameName !== undefined) {
      unlinked.delete(key);
      links.push({ id: sameName, from: cls.id });
      return [];
    }

    return [
      {
        school_year_id: toYearId,
        category_id: cls.category_id,
        name: cls.name,
        capacity: cls.capacity,
        carried_from_class_id: cls.id,
      },
    ];
  });

  for (const link of links) {
    unwrap(
      await client
        .from('classes')
        .update({ carried_from_class_id: link.from })
        .eq('id', link.id)
        .select('id')
        .single(),
      'Linking a class to the one it continues',
    );
    carriedTo.set(link.from, link.id);
  }

  if (inserts.length > 0) {
    const created = unwrap(
      await client.from('classes').insert(inserts).select('id, carried_from_class_id'),
      'Carrying the classes over',
    );
    for (const row of created) {
      if (row.carried_from_class_id !== null) carriedTo.set(row.carried_from_class_id, row.id);
    }
  }

  // Every carried class, including any a previous attempt created before it failed, so none is left
  // without a calendar.
  await generateSessionsFor(client, toYearId, [...carriedTo.values()]);

  return links.length + inserts.length;
}

/**
 * Applies a reshuffle plan: each student's open enrolment ends and a new one opens in the class the
 * plan assigns them.
 *
 * Classes named by the plan are created if the year does not have them yet, and their Sunday
 * calendar is generated to match the existing classes, or the new class could record nothing.
 */
export async function commitReshuffle(
  client: Client,
  input: CommitReshuffleInput,
): Promise<{ moved: number }> {
  if (input.placements.length === 0) return { moved: 0 };

  const existing = unwrap(
    await client
      .from('classes')
      .select('id, name, is_archived')
      .eq('school_year_id', input.schoolYearId)
      .eq('category_id', input.categoryId),
    'Loading classes',
  );

  const needed = [...new Set(input.placements.map((placement) => placement.className))];

  // Refused here, before any enrolment ends, rather than by the database halfway through: an
  // archived class takes nobody, and a plan naming one would otherwise leave students unplaced.
  const archived = needed.filter((name) =>
    existing.some((row) => row.name === name && row.is_archived),
  );
  if (archived.length > 0) {
    throw new Error(
      `${archived.join(', ')} ${archived.length === 1 ? 'is' : 'are'} archived. Unarchive ${
        archived.length === 1 ? 'it' : 'them'
      } on the Classes screen first, or plan fewer classes.`,
    );
  }

  const classId = new Map(existing.map((row) => [row.name, row.id]));
  const missing = needed.filter((name) => !classId.has(name));

  if (missing.length > 0) {
    const created = unwrap(
      await client
        .from('classes')
        .insert(
          missing.map((name) => ({
            school_year_id: input.schoolYearId,
            category_id: input.categoryId,
            name,
            capacity: 30,
          })),
        )
        .select('id, name'),
      'Creating classes',
    );

    for (const row of created) classId.set(row.name, row.id);
    await generateSessionsFor(
      client,
      input.schoolYearId,
      created.map((row) => row.id),
    );
  }

  const studentIds = input.placements.map((placement) => placement.studentId);

  // End the outgoing enrolments in one statement: one per student would be hundreds of round trips.
  unwrap(
    await client
      .from('enrollments')
      .update({ ended_on: today(), end_reason: 'year_ended' })
      .in('student_id', studentIds)
      .is('ended_on', null)
      .select('id'),
    'Closing the previous enrolments',
  );

  const rows = input.placements.flatMap((placement) => {
    const target = classId.get(placement.className);
    // A placement naming a class that could not be created is skipped rather than guessed at.
    if (target === undefined) return [];

    return [
      {
        student_id: placement.studentId,
        class_id: target,
        school_year_id: input.schoolYearId,
        started_on: today(),
      },
    ];
  });

  unwrap(
    await client.from('enrollments').insert(rows).select('id'),
    'Opening the new enrolments',
  );

  return { moved: rows.length };
}

/**
 * Gives classes the same Sundays every other class in the year already has.
 *
 * A Sunday a class already holds is left alone, so this completes a calendar as well as creating
 * one. Written a quarter at a time: carrying a whole school's classes over is a few thousand rows,
 * and one request per quarter keeps each well inside what the API will take.
 */
async function generateSessionsFor(
  client: Client,
  schoolYearId: Uuid,
  classIds: readonly Uuid[],
): Promise<void> {
  if (classIds.length === 0) return;

  const quarters = unwrap(
    await client
      .from('quarters')
      .select('id, starts_on, lesson_count')
      .eq('school_year_id', schoolYearId)
      .order('ordinal'),
    'Loading quarters',
  );

  for (const quarter of quarters) {
    const rows = quarterSundays(quarter.starts_on, quarter.lesson_count).flatMap((sunday, index) =>
      classIds.map((id) => ({
        class_id: id,
        quarter_id: quarter.id,
        session_date: sunday,
        week_ordinal: index + 1,
      })),
    );

    if (rows.length === 0) continue;

    unwrap(
      await client
        .from('class_sessions')
        .upsert(rows, { onConflict: 'class_id,session_date', ignoreDuplicates: true })
        .select('id'),
      'Creating the Sunday calendar',
    );
  }
}

export async function getAdminOverview(
  client: Client,
  on: DateOnly,
): Promise<AdminOverview | null> {
  // Through the cached reads rather than their own queries: the shell has just loaded the year and
  // its quarters to render the sidebar, so on the dashboard — the first screen anyone opens — both
  // are free, and every query below can go out at once.
  const year = await getActiveSchoolYear(client);
  if (year === null) return null;

  const quarter = await getCurrentQuarter(client, year.id, on);

  /*
   * Everything else in a single round trip.
   *
   * Sessions and enrolments used to be filtered to the year's running classes by id, so they could
   * not be asked for until the classes had arrived — two round trips one after the other. They are
   * now read for the quarter and the year and matched to those classes here, which leaves out an
   * archived class's rows just the same.
   *
   * Only Sundays up to today are fetched: future weeks contribute nothing but rows. Their marks are
   * counted rather than listed: a quarter's register runs to thousands of entries, and listing them
   * downloaded an id for each one on a phone only to count them.
   */
  const [classResult, categories, sessionResult, enrolmentResult, prepData, visitorData] =
    await Promise.all([
      client
        .from('classes')
        .select('id, name, category_id')
        .eq('school_year_id', year.id)
        .eq('is_archived', false),
      listCategories(client),
      quarter === null
        ? Promise.resolve([])
        : client
            .from('class_sessions')
            .select(
              'id, class_id, session_date, week_ordinal, offering_amount, register_entries(count)',
            )
            .eq('quarter_id', quarter.id)
            .lte('session_date', on)
            .then((result) => unwrap(result, 'Loading the quarter calendar')),
      // Paged: a large school's year of enrolments can pass the API's 1,000-row limit, and the
      // figures would then quietly leave students out.
      readAll(
        (from, to) =>
          client
            .from('enrollments')
            .select('class_id, started_on, ended_on', { count: 'exact' })
            .eq('school_year_id', year.id)
            .order('id')
            .range(from, to),
        'Loading enrolment',
      ),
      prepSummary(client, year.id, on),
      convertibleVisitorCount(client, year.id),
    ]);

  const classes = unwrap(classResult, 'Loading classes');
  const runningClassIds = new Set(classes.map((row) => row.id));

  const sessions = sessionResult.filter((row) => runningClassIds.has(row.class_id));
  const openEnrolments = enrolmentResult.filter((row) => runningClassIds.has(row.class_id));

  // The Sunday currently open for recording, or the most recent one that has passed.
  const thisWeek =
    [...new Set(sessions.map((row) => row.session_date))].sort((a, b) => b.localeCompare(a))[0] ??
    null;

  const weekSessions = sessions.filter((row) => row.session_date === thisWeek);

  const outstanding: AdminOverview['outstandingClasses'] = [];
  let complete = 0;

  for (const cls of classes) {
    const session = weekSessions.find((row) => row.class_id === cls.id);
    if (session === undefined) continue;

    const enrolled = openEnrolments.filter(
      (row) =>
        row.class_id === cls.id &&
        row.started_on <= session.session_date &&
        (row.ended_on === null || row.ended_on >= session.session_date),
    ).length;
    // An embedded count arrives as a one-element list, `[{ count }]`.
    const marked = embedded<Array<{ count: number }>>(session.register_entries)[0]?.count ?? 0;

    if (marked >= enrolled && marked > 0) complete += 1;
    else outstanding.push({ classId: cls.id, className: cls.name, unmarked: enrolled - marked });
  }

  const offeringOf = (rows: typeof sessions): number =>
    rows.reduce((sum, row) => sum + Number(row.offering_amount ?? 0), 0);

  return {
    year,
    quarter,
    weekOrdinal: weekSessions[0]?.week_ordinal ?? null,
    // A quarter's lessons plus its closing revision Sunday, rather than a count of rows: only
    // Sundays up to today are loaded, so counting them would shrink the quarter as it progresses.
    totalWeeks: quarter === null ? 0 : quarter.lessonCount + 1,
    registersDue: classes.length,
    registersComplete: complete,
    outstandingClasses: outstanding,
    enrolmentByCategory: categories.map((category) => {
      const categoryClassIds = new Set(
        classes.filter((row) => row.category_id === category.id).map((row) => row.id),
      );
      return {
        category,
        students: openEnrolments.filter(
          (row) => categoryClassIds.has(row.class_id) && row.ended_on === null,
        ).length,
      };
    }),
    offeringThisWeek: offeringOf(weekSessions),
    offeringThisQuarter: offeringOf(sessions),
    prepLastSession: prepData.last,
    pendingPassRequests: prepData.pending,
    visitorsAwaitingConversion: visitorData,
  };
}

/**
 * The last Thursday that has happened and the next one that has not, with their counts.
 *
 * Both are fetched by embedding their child rows rather than querying for them afterwards: the
 * dashboard is the first screen anyone opens, and a chain of dependent round trips is what makes it
 * feel slow on a phone.
 */
async function prepSummary(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<{ last: AdminOverview['prepLastSession']; pending: number }> {
  const [pastResult, nextResult] = await Promise.all([
    client
      .from('prep_sessions')
      .select('*, prep_attendance(status)')
      .eq('school_year_id', schoolYearId)
      .lte('session_date', on)
      .order('session_date', { ascending: false })
      .limit(1),
    client
      .from('prep_sessions')
      .select('id, pass_requests(id)')
      .eq('school_year_id', schoolYearId)
      .gte('session_date', on)
      .order('session_date')
      .limit(1),
  ]);

  const past = unwrap(pastResult, 'Loading prep sessions')[0];
  const next = unwrap(nextResult, 'Loading the next prep session')[0];

  const records =
    past === undefined ? [] : embedded<Array<{ status: string }>>(past.prep_attendance);
  const pending =
    next === undefined ? [] : embedded<Array<{ id: Uuid }>>(next.pass_requests);

  return {
    last:
      past === undefined
        ? null
        : {
            session: toPrepSession(past),
            present: records.filter((row) => row.status !== 'absent').length,
            absent: records.filter((row) => row.status === 'absent').length,
          },
    pending: pending.length,
  };
}

/**
 * Visitors who have attended enough Sundays to be enrolled.
 *
 * One query with the attendance embedded, rather than listing visitors and then counting marks:
 * the second query would have to name every visitor id, which grows with the year.
 */
async function convertibleVisitorCount(client: Client, schoolYearId: Uuid): Promise<number> {
  const visitors = unwrap(
    await client
      .from('visitors')
      .select('id, visitor_attendance(attendance)')
      .eq('school_year_id', schoolYearId)
      .is('converted_student_id', null),
    'Loading visitors',
  );

  return visitors.filter((row) => {
    const marks = embedded<Array<{ attendance: string }>>(row.visitor_attendance);
    return marks.filter((mark) => mark.attendance !== 'absent').length >= CONVERSION_THRESHOLD;
  }).length;
}

/**
 * What every class did on one Sunday, for the dashboard's Sunday report.
 *
 * Every read runs at once and each session's marks come embedded, so stepping from one Sunday to the
 * next costs a single round trip however many classes there are. Sessions are fetched by date alone
 * and matched to this year's classes afterwards, which also drops any draft year's calendar.
 */
export async function getSundayActivity(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<ClassSundayActivity[]> {
  const [classResult, categories, sessionResult, enrolmentResult, assignmentResult, markResult] =
    await Promise.all([
      client
        .from('classes')
        .select('id, name, category_id')
        .eq('school_year_id', schoolYearId)
        .eq('is_archived', false),
      listCategories(client),
      client
        .from('class_sessions')
        .select(
          'class_id, offering_amount, register_entries(student_id, attendance, participation_score, classwork_score), visitor_attendance(attendance, visitors(full_name, first_seen_on))',
        )
        .eq('session_date', on),
      // The whole year's enrolments rather than the day's roll: names for the marks are looked up
      // here, and a student who has since left the class was still marked while in it. Paged, as a
      // large school's year can pass the API's 1,000-row limit.
      readAll(
        (from, to) =>
          client
            .from('enrollments')
            .select('class_id, student_id, started_on, ended_on, students!inner(full_name)', {
              count: 'exact',
            })
            .eq('school_year_id', schoolYearId)
            .order('id')
            .range(from, to),
        'Loading enrolment',
      ),
      client
        .from('class_assignments')
        .select('class_id, profile_id, position, profiles!inner(full_name)')
        .eq('school_year_id', schoolYearId),
      client
        .from('sunday_attendance')
        .select('profile_id, status')
        .eq('school_year_id', schoolYearId)
        .eq('session_date', on),
    ]);

  const classes = unwrap(classResult, 'Loading classes');
  const sessions = unwrap(sessionResult, 'Loading the Sunday');
  const enrolments = enrolmentResult;
  const assignments = unwrap(assignmentResult, 'Loading the class workforce');
  const marks = unwrap(markResult, 'Loading Sunday attendance');

  const categoryById = new Map(categories.map((category) => [category.id, category]));
  const statusByProfile = new Map(marks.map((row) => [row.profile_id, row.status]));
  const nameByStudent = new Map(
    enrolments.map((row) => [
      row.student_id,
      embedded<{ full_name: string }>(row.students).full_name,
    ]),
  );
  const nameOf = (studentId: Uuid): string => nameByStudent.get(studentId) ?? 'Unnamed student';
  const byName = (a: string, b: string): number => a.localeCompare(b);

  return classes
    .flatMap<ClassSundayActivity>((cls) => {
      const category = categoryById.get(cls.category_id);
      if (category === undefined) return [];

      const session = sessions.find((row) => row.class_id === cls.id);
      const entries =
        session === undefined
          ? []
          : embedded<
              Array<{
                student_id: Uuid;
                attendance: AttendanceStatus;
                participation_score: number;
                classwork_score: number;
              }>
            >(session.register_entries);
      const visitorMarks =
        session === undefined
          ? []
          : embedded<
              Array<{
                attendance: AttendanceStatus;
                visitors: { full_name: string; first_seen_on: DateOnly } | null;
              }>
            >(session.visitor_attendance);

      // Who was in the class on the day, not who is in it now: joining or leaving later must never
      // change how a past Sunday reads.
      const roll = enrolments.filter(
        (row) =>
          row.class_id === cls.id &&
          row.started_on <= on &&
          (row.ended_on === null || row.ended_on >= on),
      );
      const marked = new Set(entries.map((entry) => entry.student_id));
      const namesMarked = (status: AttendanceStatus): string[] =>
        entries
          .filter((entry) => entry.attendance === status)
          .map((entry) => nameOf(entry.student_id))
          .sort(byName);
      const scoreSum = entries.reduce(
        (sum, entry) =>
          sum +
          sessionScore({
            attendance: entry.attendance,
            participation: entry.participation_score,
            classwork: entry.classwork_score,
          }),
        0,
      );

      return [
        {
          classId: cls.id,
          className: cls.name,
          category,
          hasSession: session !== undefined,
          enrolled: roll.length,
          onTimeCount: entries.filter((entry) => entry.attendance === 'present').length,
          lateNames: namesMarked('late'),
          absentNames: namesMarked('absent'),
          unmarkedNames: roll
            .filter((row) => !marked.has(row.student_id))
            .map((row) => nameOf(row.student_id))
            .sort(byName),
          visitors: visitorMarks
            .flatMap((mark) =>
              mark.attendance === 'absent' || mark.visitors === null
                ? []
                : [
                    {
                      fullName: mark.visitors.full_name,
                      isFirstVisit: mark.visitors.first_seen_on === on,
                    },
                  ],
            )
            .sort((a, b) => byName(a.fullName, b.fullName)),
          averageScore: entries.length === 0 ? null : scoreSum / entries.length,
          offeringAmount:
            session === undefined || session.offering_amount === null
              ? null
              : Number(session.offering_amount),
          // Teachers before the secretary, as the class page lists them.
          workforce: assignments
            .filter((row) => row.class_id === cls.id)
            .map((row) => ({
              profileId: row.profile_id,
              fullName: embedded<{ full_name: string }>(row.profiles).full_name,
              position: row.position,
              status: statusByProfile.get(row.profile_id) ?? null,
            }))
            .sort((a, b) =>
              a.position === b.position
                ? byName(a.fullName, b.fullName)
                : a.position === 'teacher'
                  ? -1
                  : 1,
            ),
        },
      ];
    })
    .sort(
      (a, b) =>
        a.category.displayOrder - b.category.displayOrder || byName(a.className, b.className),
    );
}

/**
 * Students to deal into this year's classes in one category.
 *
 * Two kinds. Those enrolled in one of this year's classes now, for a reshuffle part way through the
 * year. And those who finished last year in this category and have not been placed this year —
 * the start-of-year case. Activating a year ends every enrolment, so without the second kind a new
 * year would have nobody to reshuffle into the classes it carried over.
 *
 * A student who left, moved category or was archived is not picked up from last year: only an
 * enrolment the year itself ended counts.
 */
export async function listReshuffleCandidates(
  client: Client,
  categoryId: Uuid,
  schoolYearId: Uuid,
): Promise<ReshuffleCandidateRow[]> {
  /*
   * Two round trips where there were six.
   *
   * This read the year, then last year and this year's classes, then last year's classes, then the
   * enrolments, then who was placed already, then everyone's attendance — each waiting on the one
   * before. The classes are now reached through the enrolments, the years come from one list, and
   * each student's attendance is counted inside the enrolment read. Only last year's enrolments wait,
   * for last year's id.
   *
   * No list of ids goes in a URL any more either: a category's students ran to hundreds of them.
   * And the attendance is counted in the database rather than listed, since a category's marks
   * across the years ran past the API's 1,000-row limit and the counts came up short.
   */
  const [years, open, placedRows] = await Promise.all([
    listSchoolYears(client),
    readAll(
      (from, to) =>
        client
          .from('enrollments')
          .select(
            'class_id, classes!inner(name, category_id, school_year_id), students!inner(id, full_name, gender, register_entries(count))',
            { count: 'exact' },
          )
          .is('ended_on', null)
          .eq('classes.category_id', categoryId)
          .eq('classes.school_year_id', schoolYearId)
          .neq('students.register_entries.attendance', 'absent')
          .order('id')
          .range(from, to),
      'Loading enrolment',
    ),
    // Anyone already enrolled somewhere this year, in any category, is not dealt in again.
    readAll(
      (from, to) =>
        client
          .from('enrollments')
          .select('student_id', { count: 'exact' })
          .eq('school_year_id', schoolYearId)
          .is('ended_on', null)
          .order('id')
          .range(from, to),
      'Checking who is placed already',
    ),
  ]);

  const year = years.find((entry) => entry.id === schoolYearId);
  if (year === undefined) return [];

  // The year that ended most recently before this one began.
  const previousYear = years
    .filter((entry) => entry.endsOn < year.startsOn)
    .sort((a, b) => b.endsOn.localeCompare(a.endsOn))[0];

  const finishedRows =
    previousYear === undefined
      ? []
      : await readAll(
          (from, to) =>
            client
              .from('enrollments')
              .select(
                'class_id, ended_on, classes!inner(name, category_id, school_year_id), students!inner(id, full_name, gender, is_active, register_entries(count))',
                { count: 'exact' },
              )
              .eq('end_reason', 'year_ended')
              .eq('classes.category_id', categoryId)
              .eq('classes.school_year_id', previousYear.id)
              .neq('students.register_entries.attendance', 'absent')
              .order('id')
              .range(from, to),
          'Loading last year enrolment',
        );

  interface CandidateStudent {
    id: Uuid;
    full_name: string;
    gender: 'male' | 'female';
    is_active?: boolean;
    /** Sundays attended, all time: an embedded count arrives as a one-element list. */
    register_entries: Array<{ count: number }>;
  }

  // Keyed by student, so someone in both lists is dealt once, from the class they are in now.
  const candidates = new Map<Uuid, ReshuffleCandidateRow>();

  for (const row of open) {
    const student = embedded<CandidateStudent>(row.students);
    candidates.set(student.id, {
      studentId: student.id,
      fullName: student.full_name,
      gender: student.gender,
      previousClassId: row.class_id,
      previousClassName: embedded<{ name: string }>(row.classes).name,
      attendedCount: student.register_entries[0]?.count ?? 0,
    });
  }

  const placed = new Set(placedRows.map((row) => row.student_id));

  // Latest first, so a student reshuffled part way through last year is placed from the class they
  // finished it in.
  const finished = [...finishedRows].sort((a, b) =>
    (b.ended_on ?? '').localeCompare(a.ended_on ?? ''),
  );

  for (const row of finished) {
    const student = embedded<CandidateStudent>(row.students);
    if (student.is_active !== true || placed.has(student.id) || candidates.has(student.id)) continue;

    candidates.set(student.id, {
      studentId: student.id,
      fullName: student.full_name,
      gender: student.gender,
      previousClassId: row.class_id,
      previousClassName: embedded<{ name: string }>(row.classes).name,
      attendedCount: student.register_entries[0]?.count ?? 0,
    });
  }

  return [...candidates.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
}


export async function getRegisterGrid(
  client: Client,
  classId: Uuid,
  quarterId: Uuid,
  on: DateOnly,
): Promise<RegisterGrid> {
  // The marks come embedded in their Sundays. Asked for separately, they had to name every session,
  // so they could only go once the sessions had arrived: two round trips where one does.
  const [sessionResult, enrolmentResult, quarterResult] = await Promise.all([
    client
      .from('class_sessions')
      .select('*, register_entries(*)')
      .eq('class_id', classId)
      .eq('quarter_id', quarterId)
      .lte('session_date', on)
      .order('week_ordinal'),
    client
      .from('enrollments')
      .select('started_on, ended_on, students!inner(*)')
      .eq('class_id', classId),
    client.from('quarters').select('starts_on, ends_on').eq('id', quarterId).maybeSingle(),
  ]);

  const sessionRows = unwrap(sessionResult, 'Loading Sundays');
  const sessions = sessionRows.map(toClassSession);
  const entries = sessionRows.flatMap((row) =>
    embedded<Array<Row<'register_entries'>>>(row.register_entries).map(toRegisterEntry),
  );
  const quarter = unwrapMaybe(quarterResult, 'Loading the quarter');

  /*
   * Everyone enrolled at any point in the quarter, not only those enrolled now. Every enrolment ends
   * when its year closes, so "enrolled now" would show a past quarter as an empty class. A teacher
   * still sees only their current students: the policy on `students` hides anyone who has left.
   */
  const byId = new Map<Uuid, Student>();
  for (const row of unwrap(enrolmentResult, 'Loading the roster')) {
    const overlaps =
      quarter === null ||
      (row.started_on <= quarter.ends_on &&
        (row.ended_on === null || row.ended_on >= quarter.starts_on));
    if (!overlaps) continue;

    const student = toStudent(embedded<Row<'students'>>(row.students));
    byId.set(student.id, student);
  }
  const students = [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));

  const rows = students.map((student) => {
    const cells = sessions.map((session) => ({
      sessionId: session.id,
      entry:
        entries.find(
          (entry) => entry.classSessionId === session.id && entry.studentId === student.id,
        ) ?? null,
    }));

    const marked = cells.filter((cell) => cell.entry !== null);

    return {
      student,
      entries: cells,
      recorded: marked.length,
      total: marked.reduce(
        (sum, cell) =>
          sum +
          (cell.entry === null
            ? 0
            : sessionScore({
                attendance: cell.entry.attendance,
                participation: cell.entry.participationScore,
                classwork: cell.entry.classworkScore,
              })),
        0,
      ),
    };
  });

  const sessionTotals = sessions.map((session) => {
    const marks = entries.filter((entry) => entry.classSessionId === session.id);
    const scores = marks.map((entry) =>
      sessionScore({
        attendance: entry.attendance,
        participation: entry.participationScore,
        classwork: entry.classworkScore,
      }),
    );

    return {
      sessionId: session.id,
      present: marks.filter((entry) => entry.attendance !== 'absent').length,
      absent: marks.filter((entry) => entry.attendance === 'absent').length,
      average:
        scores.length === 0 ? 0 : scores.reduce((sum, score) => sum + score, 0) / scores.length,
    };
  });

  return { sessions, rows, sessionTotals };
}

/**
 * Students ranked by their total score, within a class, a category or the whole school.
 *
 * Scoped to one school year: the one given, else the class's own, else the active one. It used to
 * take every class in the scope from every year, so ranking a category or the whole school over a
 * whole year added up marks from earlier years as well.
 *
 * One round trip, with each student's marks nested under their enrolment. The marks used to be read
 * flat for every Sunday in scope, after two other round trips to find those Sundays — and the API
 * returns at most 1,000 rows, so across the school that cut the marks short within a couple of
 * Sundays and the totals came out wrong. Only the enrolments are rows now; the marks inside them are
 * not counted against that limit.
 */
export async function listScoreRankings(
  client: Client,
  scope: { schoolYearId?: Uuid; classId?: Uuid; categoryId?: Uuid },
  quarterId?: Uuid,
): Promise<ScoreRanking[]> {
  // A class belongs to one year already, so only a wider scope needs one supplied or looked up.
  const schoolYearId =
    scope.schoolYearId ??
    (scope.classId === undefined ? (await getActiveSchoolYear(client))?.id : undefined);
  if (scope.classId === undefined && schoolYearId === undefined) return [];

  let request = client
    .from('enrollments')
    .select(
      'class_id, classes!inner(name, school_year_id, category_id), students!inner(*, register_entries(attendance, participation_score, classwork_score, class_sessions!inner(class_id, quarter_id, classes!inner(school_year_id, category_id))))',
    )
    .is('ended_on', null);

  // Who is ranked: the open enrolments in the classes in scope.
  if (scope.classId !== undefined) request = request.eq('class_id', scope.classId);
  else if (scope.categoryId !== undefined) {
    request = request.eq('classes.category_id', scope.categoryId);
  }
  if (schoolYearId !== undefined) request = request.eq('classes.school_year_id', schoolYearId);

  // What counts: their marks on Sundays in the same scope, so someone who changed class part way
  // through is ranked in this one on what they scored in it.
  const sundays = 'students.register_entries.class_sessions';
  if (scope.classId !== undefined) request = request.eq(`${sundays}.class_id`, scope.classId);
  else if (scope.categoryId !== undefined) {
    request = request.eq(`${sundays}.classes.category_id`, scope.categoryId);
  }
  if (schoolYearId !== undefined) {
    request = request.eq(`${sundays}.classes.school_year_id`, schoolYearId);
  }
  if (quarterId !== undefined) request = request.eq(`${sundays}.quarter_id`, quarterId);

  const enrolments = unwrap(await request, 'Loading the rankings');

  const scored = enrolments
    .map((row) => {
      const studentRow = embedded<
        Row<'students'> & {
          register_entries: Array<{
            attendance: AttendanceStatus;
            participation_score: number;
            classwork_score: number;
          }>;
        }
      >(row.students);
      const student = toStudent(studentRow);
      const marks = studentRow.register_entries;
      const total = marks.reduce(
        (sum, entry) =>
          sum +
          sessionScore({
            attendance: entry.attendance,
            participation: entry.participation_score,
            classwork: entry.classwork_score,
          }),
        0,
      );

      return {
        student,
        className: embedded<{ name: string }>(row.classes).name,
        sessionsRecorded: marks.length,
        totalScore: total,
        averageScore: marks.length === 0 ? 0 : total / marks.length,
      };
    })
    .sort(
      (a, b) => b.totalScore - a.totalScore || a.student.fullName.localeCompare(b.student.fullName),
    );

  // Equal totals share a rank, and the next rank skips: 1, 2, 2, 4.
  const rankings: ScoreRanking[] = [];
  scored.forEach((row, index) => {
    const previous = scored[index - 1];
    const rank =
      previous !== undefined && previous.totalScore === row.totalScore
        ? (rankings[index - 1]?.rank ?? index + 1)
        : index + 1;

    rankings.push({ ...row, rank, isTied: false });
  });

  for (const ranking of rankings) {
    ranking.isTied = rankings.filter((other) => other.rank === ranking.rank).length > 1;
  }

  return rankings;
}

export async function listOfferingSummary(
  client: Client,
  schoolYearId: Uuid,
  quarterId?: Uuid,
): Promise<OfferingSummaryRow[]> {
  /*
   * Each class with its offering Sundays nested inside, in one round trip. The Sundays used to be a
   * second query naming every class, sent once the classes had arrived; and as their own rows, a
   * whole year of them across the school ran past the API's 1,000-row limit and the totals came up
   * short. The filters on the embed narrow which Sundays are nested, not which classes come back.
   */
  let request = client
    .from('classes')
    .select('id, name, categories!inner(name), class_sessions(offering_amount)')
    .eq('school_year_id', schoolYearId)
    .eq('is_archived', false)
    .not('class_sessions.offering_amount', 'is', null);

  if (quarterId !== undefined) request = request.eq('class_sessions.quarter_id', quarterId);

  const classes = unwrap(await request, 'Loading offerings');

  return classes
    .map<OfferingSummaryRow>((cls) => {
      const rows = embedded<Array<{ offering_amount: number | string | null }>>(
        cls.class_sessions,
      );
      return {
        className: cls.name,
        categoryName: embedded<{ name: string }>(cls.categories).name,
        sundays: rows.length,
        total: rows.reduce((sum, row) => sum + Number(row.offering_amount ?? 0), 0),
      };
    })
    .sort((a, b) => b.total - a.total);
}

/**
 * Each quarter of a year with its headline figures.
 *
 * Read in a handful of whole-year queries and grouped in memory rather than one query per quarter:
 * four quarters times four metrics would be sixteen round trips for a screen that shows one table.
 */
export async function listQuarterReport(
  client: Client,
  schoolYearId: Uuid,
): Promise<QuarterReportRow[]> {
  const upTo = today();

  // The quarters alongside the rest rather than before it: none of the other reads needs them, and
  // they are usually cached.
  const [quarters, sessions, visitorMarks, enrolments, absences] = await Promise.all([
    listQuarters(client, schoolYearId),
    // Sundays actually reached, so a quarter still running is not judged on weeks it has not held.
    unwrapAll(
      (from, to) =>
        client
          .from('class_sessions')
          .select('quarter_id, session_date, classes!inner(school_year_id)', { count: 'exact' })
          .eq('classes.school_year_id', schoolYearId)
          .lte('session_date', upTo)
          .order('id')
          .range(from, to),
      'Loading the Sundays',
    ),
    unwrapAll(
      (from, to) =>
        client
          .from('visitor_attendance')
          .select(
            'visitor_id, attendance, class_sessions!inner(quarter_id, classes!inner(school_year_id))',
            { count: 'exact' },
          )
          .eq('class_sessions.classes.school_year_id', schoolYearId)
          .neq('attendance', 'absent')
          .order('id')
          .range(from, to),
      'Loading visitor attendance',
    ),
    unwrapAll(
      (from, to) =>
        client
          .from('enrollments')
          .select('student_id, started_on, ended_on, students(converted_from_visitor_id)', {
            count: 'exact',
          })
          .eq('school_year_id', schoolYearId)
          .order('id')
          .range(from, to),
      'Loading enrolments',
    ),
    unwrapAll(
      (from, to) =>
        client
          .from('register_entries')
          .select('student_id, class_sessions!inner(quarter_id, classes!inner(school_year_id))', {
            count: 'exact',
          })
          .eq('class_sessions.classes.school_year_id', schoolYearId)
          .eq('attendance', 'absent')
          .order('id')
          .range(from, to),
      'Loading absences',
    ),
  ]);

  return quarters.map((q) => {
    // Enrolled at any point in the quarter, whether or not they are still on a roster, and keyed by
    // student so one moved between classes counts once. The value records how they came in.
    const enrolled = new Map<string, boolean>();
    for (const row of enrolments as EnrolmentSpan[]) {
      if (row.started_on <= q.endsOn && (row.ended_on === null || row.ended_on >= q.startsOn)) {
        enrolled.set(row.student_id, (row.students?.converted_from_visitor_id ?? null) !== null);
      }
    }
    const fromVisitors = [...enrolled.values()].filter(Boolean).length;

    // Counted once each, so a visitor who came four Sundays is one guest, not four.
    const visitorIds = new Set(
      visitorMarks
        .filter((row) => quarterOf(row) === q.id)
        .map((row) => (row as { visitor_id: string }).visitor_id),
    );

    const absenceCounts = new Map<string, number>();
    for (const row of absences) {
      if (quarterOf(row) !== q.id) continue;
      const studentId = (row as { student_id: string }).student_id;
      absenceCounts.set(studentId, (absenceCounts.get(studentId) ?? 0) + 1);
    }

    return {
      quarter: q,
      sundaysHeld: new Set(
        sessions
          .filter((row) => (row as { quarter_id: string }).quarter_id === q.id)
          .map((row) => (row as { session_date: string }).session_date),
      ).size,
      visitorsPresent: visitorIds.size,
      studentsEnrolled: enrolled.size,
      studentsRegistered: enrolled.size - fromVisitors,
      visitorsEnrolled: fromVisitors,
      studentsFrequentlyAbsent: [...absenceCounts.values()].filter(isFrequentlyAbsent).length,
    };
  });
}

/** An enrolment's span, with whether its student first came as a visitor. */
interface EnrolmentSpan {
  student_id: string;
  started_on: DateOnly;
  ended_on: DateOnly | null;
  students: { converted_from_visitor_id: string | null } | null;
}

/** The quarter a row's embedded session belongs to. */
function quarterOf(row: unknown): string | null {
  const session = (row as { class_sessions?: { quarter_id?: string } }).class_sessions;
  return session?.quarter_id ?? null;
}

/** Unwraps a query whose embedded joins defeat the generated row types. */
/**
 * Every row of a report's read, as plain values the report narrows itself.
 *
 * Paged through `readAll`: these are whole-year reads across the school, which pass the API's 1,000-row
 * limit within weeks, and taking only what one request returned made every total built on them low.
 */
async function unwrapAll(
  page: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: unknown; error: PostgrestError | null; count: number | null }>,
  context: string,
): Promise<unknown[]> {
  return (await readAll(page, context)) as unknown[];
}

/**
 * Visitors per class per quarter.
 *
 * Driven from `visitor_attendance` rather than from `visitors`, because a guest's class is decided by
 * the Sunday they attended: the register they appear on belongs to a class, and that is where they
 * were actually received. `visitors.class_id` records where they were first captured, which is the
 * same thing in the ordinary case and wrong for anyone who visited two classes.
 *
 * A quarter with no visitors produces no row. Listing every class against every quarter would bury
 * the classes that did receive guests in a table mostly of zeroes.
 */
export async function listVisitorsByClass(
  client: Client,
  schoolYearId: Uuid,
  quarterId?: Uuid,
): Promise<VisitorByClassRow[]> {
  const marks = (from: number, to: number) => {
    let request = client
      .from('visitor_attendance')
      .select(
        'visitor_id, visitors!inner(id, converted_student_id), class_sessions!inner(quarter_id, class_id, classes!inner(name, school_year_id, categories!inner(name)))',
        { count: 'exact' },
      )
      .eq('class_sessions.classes.school_year_id', schoolYearId)
      // Absent visitors were expected but did not come, so they are not guests the class received.
      .neq('attendance', 'absent');

    if (quarterId !== undefined) request = request.eq('class_sessions.quarter_id', quarterId);
    return request.order('id').range(from, to);
  };

  // The quarters through the cache, alongside the marks.
  const [rows, quarters] = await Promise.all([
    unwrapAll(marks, 'Loading visitor attendance'),
    listQuarters(client, schoolYearId),
  ]);

  const quarterLabels = new Map(quarters.map((quarter) => [quarter.id, quarter.label]));

  interface Group {
    classId: Uuid;
    className: string;
    categoryName: string;
    quarterId: Uuid;
    /** Visits per visitor, so the conversion threshold can be judged per person. */
    visits: Map<string, { count: number; isConverted: boolean }>;
  }

  const groups = new Map<string, Group>();

  for (const row of rows) {
    const mark = row as {
      visitor_id: string;
      visitors: { converted_student_id: string | null };
      class_sessions: {
        quarter_id: string | null;
        class_id: string;
        classes: { name: string; categories: { name: string } };
      };
    };

    const session = mark.class_sessions;
    if (session.quarter_id === null) continue;

    const key = `${session.class_id}:${session.quarter_id}`;
    let group = groups.get(key);

    if (group === undefined) {
      group = {
        classId: session.class_id,
        className: session.classes.name,
        categoryName: session.classes.categories.name,
        quarterId: session.quarter_id,
        visits: new Map(),
      };
      groups.set(key, group);
    }

    // Counted once each: a visitor who came four Sundays is one guest, not four.
    const existing = group.visits.get(mark.visitor_id);
    if (existing === undefined) {
      group.visits.set(mark.visitor_id, {
        count: 1,
        isConverted: mark.visitors.converted_student_id !== null,
      });
    } else {
      existing.count += 1;
    }
  }

  return [...groups.values()]
    .map<VisitorByClassRow>((group) => {
      const visitors = [...group.visits.values()];

      return {
        classId: group.classId,
        className: group.className,
        categoryName: group.categoryName,
        quarterId: group.quarterId,
        quarterLabel: quarterLabels.get(group.quarterId) ?? 'Unknown quarter',
        received: visitors.length,
        enrolled: visitors.filter((visitor) => visitor.isConverted).length,
        // Due a decision: they have come often enough to be asked, and have not been.
        awaitingConversion: visitors.filter(
          (visitor) => !visitor.isConverted && visitor.count >= CONVERSION_THRESHOLD,
        ).length,
      };
    })
    .sort(
      (a, b) =>
        a.quarterLabel.localeCompare(b.quarterLabel) || a.className.localeCompare(b.className),
    );
}

/** The students behind a quarter's absence figure, most absences first. */
export async function listFrequentAbsences(
  client: Client,
  schoolYearId: Uuid,
  quarterId?: Uuid,
): Promise<FrequentAbsenceRow[]> {
  const absences = (from: number, to: number) => {
    let request = client
      .from('register_entries')
      .select(
        'student_id, students!inner(*), class_sessions!inner(quarter_id, class_id, classes!inner(name, school_year_id))',
        { count: 'exact' },
      )
      .eq('class_sessions.classes.school_year_id', schoolYearId)
      .eq('attendance', 'absent');

    if (quarterId !== undefined) request = request.eq('class_sessions.quarter_id', quarterId);
    return request.order('id').range(from, to);
  };

  /*
   * The denominator: Sundays each class actually held, so "8 absences" can be read against how many
   * chances there were.
   *
   * Read alongside the absences rather than after them, which it never depended on. Counted per
   * class in the database, too: listed as rows, a year of Sundays across the school ran past the
   * API's 1,000-row limit and later classes were reported as having held none. The filters on the
   * embed narrow which Sundays are counted, not which classes come back.
   */
  let heldRequest = client
    .from('classes')
    .select('id, class_sessions(count)')
    .eq('school_year_id', schoolYearId)
    .lte('class_sessions.session_date', today());
  if (quarterId !== undefined) {
    heldRequest = heldRequest.eq('class_sessions.quarter_id', quarterId);
  }

  const [rows, heldResult] = await Promise.all([
    unwrapAll(absences, 'Loading absences'),
    heldRequest,
  ]);

  const heldByClass = new Map<string, number>(
    unwrap(heldResult, 'Loading the Sundays').map(
      (row) =>
        [
          row.id,
          // An embedded count arrives as a one-element list, `[{ count }]`.
          embedded<Array<{ count: number }>>(row.class_sessions)[0]?.count ?? 0,
        ] as const,
    ),
  );

  const byStudent = new Map<string, { row: FrequentAbsenceRow; classId: string }>();

  for (const raw of rows) {
    const entry = raw as {
      student_id: string;
      students: Row<'students'>;
      class_sessions: { class_id: string; classes: { name: string } };
    };

    const existing = byStudent.get(entry.student_id);
    if (existing === undefined) {
      byStudent.set(entry.student_id, {
        classId: entry.class_sessions.class_id,
        row: {
          student: toStudent(entry.students),
          className: entry.class_sessions.classes.name,
          absences: 1,
          sundaysHeld: 0,
        },
      });
    } else {
      existing.row.absences += 1;
    }
  }

  const concerning = [...byStudent.values()].filter((entry) => isFrequentlyAbsent(entry.row.absences));
  if (concerning.length === 0) return [];

  return concerning
    .map((entry) => ({ ...entry.row, sundaysHeld: heldByClass.get(entry.classId) ?? 0 }))
    .sort((a, b) => b.absences - a.absences || a.student.fullName.localeCompare(b.student.fullName));
}

/**
 * Prep and Sunday attendance for every workforce member.
 *
 * Both duties in one row because they answer the same question — is this person turning up — and
 * reading them from two screens would make comparing them the reader's job.
 */
export async function listWorkforceReport(
  client: Client,
  schoolYearId: Uuid,
  quarterId?: Uuid,
): Promise<WorkforceReportRow[]> {
  const upTo = today();

  const prepSessions = (from: number, to: number) => {
    let request = client
      .from('prep_sessions')
      .select('id, quarter_id', { count: 'exact' })
      .eq('school_year_id', schoolYearId)
      .lte('session_date', upTo);
    if (quarterId !== undefined) request = request.eq('quarter_id', quarterId);
    return request.order('id').range(from, to);
  };

  const sundayMarks = (from: number, to: number) => {
    let request = client
      .from('sunday_attendance')
      .select('profile_id, status, quarter_id', { count: 'exact' })
      .eq('school_year_id', schoolYearId);
    if (quarterId !== undefined) request = request.eq('quarter_id', quarterId);
    return request.order('id').range(from, to);
  };

  // The same Thursdays as `prepSessions`, reached through the join rather than by their ids, which
  // had to be fetched first.
  const prepAttendance = (from: number, to: number) => {
    let request = client
      .from('prep_attendance')
      .select('profile_id, status, prep_sessions!inner(school_year_id, session_date, quarter_id)', {
        count: 'exact',
      })
      .eq('prep_sessions.school_year_id', schoolYearId)
      .lte('prep_sessions.session_date', upTo)
      .neq('status', 'absent');
    if (quarterId !== undefined) request = request.eq('prep_sessions.quarter_id', quarterId);
    return request.order('id').range(from, to);
  };

  // Everything at once. This was the workforce, then three reads, then the prep marks: three round
  // trips one after the other, though nothing but the marks depended on anything before it.
  const [profileResult, preps, sundays, assignments, prepMarks] = await Promise.all([
    client.from('profiles').select('*').eq('is_active', true).order('full_name'),
    unwrapAll(prepSessions, 'Loading the prep sessions'),
    unwrapAll(sundayMarks, 'Loading Sunday attendance'),
    unwrapAll(
      (from, to) =>
        client
          .from('class_assignments')
          .select('profile_id, classes!inner(name)', { count: 'exact' })
          .eq('school_year_id', schoolYearId)
          .order('id')
          .range(from, to),
      'Loading class assignments',
    ),
    unwrapAll(prepAttendance, 'Loading prep attendance'),
  ]);

  const profiles = unwrap(profileResult, 'Loading the workforce');
  if (profiles.length === 0) return [];

  const prepByProfile = tally(prepMarks, 'profile_id');
  const sundayAttended = tally(
    sundays.filter((row) => (row as { status: string }).status !== 'absent'),
    'profile_id',
  );
  const sundayRecorded = tally(sundays, 'profile_id');

  const classByProfile = new Map(
    assignments.map((raw) => {
      const row = raw as { profile_id: string; classes: { name: string } };
      return [row.profile_id, row.classes.name];
    }),
  );

  return profiles.map((profile) => ({
    profile: toProfile(profile),
    className: classByProfile.get(profile.id) ?? null,
    prepHeld: preps.length,
    prepAttended: prepByProfile.get(profile.id) ?? 0,
    // Sundays held is per person: attendance is only recorded for those on duty that week.
    sundaysHeld: sundayRecorded.get(profile.id) ?? 0,
    sundaysAttended: sundayAttended.get(profile.id) ?? 0,
    isAlwaysRemote: profile.is_always_remote,
  }));
}

function tally(rows: readonly unknown[], key: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const raw of rows) {
    const id = (raw as Record<string, string>)[key];
    if (id === undefined) continue;
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/**
 * Opens a class in a category for the active year.
 *
 * The Sundays are created with it. A class without them has an empty register for the whole year
 * and no way to get one short of a reshuffle, which is not what someone adding a class in October
 * is asking for.
 */
export async function createClass(
  client: Client,
  input: CreateClassInput,
): Promise<Class> {
  const name = input.name.trim();
  if (name === '') throw new Error('A class needs a name.');

  // DECISIONS.md puts a class at roughly 10–15 students; the column defaults to 15 already.
  const capacity = input.capacity ?? 15;
  if (!Number.isInteger(capacity) || capacity <= 0) {
    throw new Error('Capacity has to be a whole number above zero.');
  }

  const year = unwrapMaybe(
    await client.from('school_years').select('id').eq('status', 'active').maybeSingle(),
    'Loading the active school year',
  );
  if (year === null) throw new Error('There is no active school year. Set one up to begin.');

  const row = unwrap(
    await client
      .from('classes')
      .insert({
        school_year_id: year.id,
        category_id: input.categoryId,
        name,
        capacity,
      })
      .select('*')
      .single(),
    'Adding the class',
  );

  await generateSessionsFor(client, year.id, [row.id]);
  invalidateReferenceCache(client);

  return toClass(row);
}

/** A class with the status of the year it belongs to, which decides what may still change. */
async function loadClassWithYear(
  client: Client,
  classId: Uuid,
): Promise<{ row: Row<'classes'>; yearStatus: SchoolYearStatus }> {
  const row = unwrapMaybe(
    await client
      .from('classes')
      .select('*, school_years!inner(status)')
      .eq('id', classId)
      .maybeSingle(),
    'Loading the class',
  );
  if (row === null) throw new Error('That class could not be found.');

  return {
    row: embedded<Row<'classes'>>(row),
    yearStatus: embedded<{ status: SchoolYearStatus }>(row.school_years).status,
  };
}

/**
 * Renames a class or changes its capacity.
 *
 * This year's classes only. A past year's class is the record of how that year ran, and renaming it
 * would rewrite its reports; a rename made now applies from this year on.
 */
export async function updateClass(
  client: Client,
  classId: Uuid,
  input: UpdateClassInput,
): Promise<Class> {
  const changes: { name?: string; capacity?: number } = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (name === '') throw new Error('A class needs a name.');
    changes.name = name;
  }
  if (input.capacity !== undefined) {
    if (!Number.isInteger(input.capacity) || input.capacity <= 0) {
      throw new Error('Capacity has to be a whole number above zero.');
    }
    changes.capacity = input.capacity;
  }

  const { row, yearStatus } = await loadClassWithYear(client, classId);
  if (yearStatus !== 'active') {
    throw new Error(
      'Only a class in the current school year can be changed. Past years are kept as they ran.',
    );
  }
  if (Object.keys(changes).length === 0) return toClass(row);

  const updated = unwrap(
    await client.from('classes').update(changes).eq('id', classId).select('*').single(),
    'Saving the class',
  );

  invalidateReferenceCache(client);
  return toClass(updated);
}

/**
 * Archives a class, or brings an archived one back.
 *
 * Archiving is refused while students are enrolled: they are moved first, so nobody is left on a
 * register that can no longer be marked. Workforce still assigned stay assigned, and see their class
 * as archived until they are moved or it returns. The database enforces the same rule.
 *
 * Unarchiving a class archived this year simply reopens it. One archived in an earlier year is opened
 * again in the active year, linked to the old one so its history follows it, with this year's Sundays
 * on its calendar. Either way the class returned is the one now running.
 */
export async function setClassArchived(
  client: Client,
  classId: Uuid,
  isArchived: boolean,
): Promise<Class> {
  const { row, yearStatus } = await loadClassWithYear(client, classId);

  if (isArchived) {
    if (row.is_archived) return toClass(row);
    if (yearStatus !== 'active') {
      throw new Error('Only a class in the current school year can be archived.');
    }

    // Counted here so the refusal can say how many, rather than relying on the database's wording.
    const enrolled = unwrap(
      await client.from('enrollments').select('id').eq('class_id', classId).is('ended_on', null),
      'Checking the roster',
    ).length;
    if (enrolled > 0) {
      throw new Error(
        `Move the ${enrolled} ${enrolled === 1 ? 'student' : 'students'} in ${row.name} to another class before archiving it.`,
      );
    }

    const archived = unwrap(
      await client
        .from('classes')
        .update({ is_archived: true })
        .eq('id', classId)
        .select('*')
        .single(),
      'Archiving the class',
    );
    invalidateReferenceCache(client);
    return toClass(archived);
  }

  if (!row.is_archived) return toClass(row);

  if (yearStatus !== 'closed') {
    const restored = unwrap(
      await client
        .from('classes')
        .update({ is_archived: false })
        .eq('id', classId)
        .select('*')
        .single(),
      'Unarchiving the class',
    );
    invalidateReferenceCache(client);
    return toClass(restored);
  }

  // Archived in an earlier year: it runs again in this one, as the next link in its history.
  const successor = unwrapMaybe(
    await client.from('classes').select('id').eq('carried_from_class_id', classId).maybeSingle(),
    'Checking the class history',
  );
  if (successor !== null) throw new Error('This class already continues in a later year.');

  const yearId = await requireActiveYearId(client);
  const reopened = unwrap(
    await client
      .from('classes')
      .insert({
        school_year_id: yearId,
        category_id: row.category_id,
        name: row.name,
        capacity: row.capacity,
        carried_from_class_id: row.id,
      })
      .select('*')
      .single(),
    'Bringing the class back',
  );

  await generateSessionsFor(client, yearId, [reopened.id]);
  invalidateReferenceCache(client);
  return toClass(reopened);
}

/**
 * Every class that is archived and has not run since, with the year it stopped in.
 *
 * A class archived one year and brought back in a later one is not listed: it is running again, and
 * the archived row is only the record of the year it stopped.
 */
export async function listArchivedClasses(client: Client): Promise<ArchivedClassRow[]> {
  const [archivedResult, continuedResult, years] = await Promise.all([
    client.from('classes').select('*, categories!inner(*)').eq('is_archived', true),
    client.from('classes').select('carried_from_class_id').not('carried_from_class_id', 'is', null),
    listSchoolYears(client),
  ]);

  const continued = new Set(
    unwrap(continuedResult, 'Loading the class history').map((row) => row.carried_from_class_id),
  );
  const yearById = new Map(years.map((year) => [year.id, year]));

  return unwrap(archivedResult, 'Loading archived classes')
    .flatMap<ArchivedClassRow>((row) => {
      const schoolYear = yearById.get(row.school_year_id);
      if (continued.has(row.id) || schoolYear === undefined) return [];

      return [
        {
          class: toClass(row),
          category: toCategory(embedded<Row<'categories'>>(row.categories)),
          schoolYear,
        },
      ];
    })
    .sort(
      (a, b) =>
        a.category.displayOrder - b.category.displayOrder ||
        a.class.name.localeCompare(b.class.name),
    );
}

/**
 * Every year a class ran, oldest first.
 *
 * Each year is its own row, joined to the one before by the carry-over link, so the chain is walked
 * back to its first year and then forward to its last. A class only ever carries within its
 * category, so that is the whole search.
 */
export async function listClassYears(client: Client, classId: Uuid): Promise<ClassYearLink[]> {
  // The category's classes reached through the class itself, rather than reading its category first
  // and then asking for that category's classes: one round trip where it was two, on the page the
  // class opens on.
  const [startResult, years] = await Promise.all([
    client
      .from('classes')
      .select(
        'categories!inner(classes(id, name, school_year_id, is_archived, carried_from_class_id))',
      )
      .eq('id', classId)
      .maybeSingle(),
    listSchoolYears(client),
  ]);

  const start = unwrapMaybe(startResult, 'Loading the class across years');
  if (start === null) return [];

  const rows = embedded<{
    classes: Array<{
      id: Uuid;
      name: string;
      school_year_id: Uuid;
      is_archived: boolean;
      carried_from_class_id: Uuid | null;
    }>;
  }>(start.categories).classes;
  const byId = new Map(rows.map((row) => [row.id, row]));
  const successorOf = new Map(
    rows.flatMap((row) =>
      row.carried_from_class_id === null ? [] : [[row.carried_from_class_id, row] as const],
    ),
  );

  // The seen sets stop a damaged link from looping forever; the unique index already prevents forks.
  let first = byId.get(classId);
  const walkedBack = new Set<Uuid>();
  while (first !== undefined && first.carried_from_class_id !== null && !walkedBack.has(first.id)) {
    walkedBack.add(first.id);
    const previous = byId.get(first.carried_from_class_id);
    if (previous === undefined) break;
    first = previous;
  }

  const chain: typeof rows = [];
  const walkedForward = new Set<Uuid>();
  for (let cursor = first; cursor !== undefined && !walkedForward.has(cursor.id); ) {
    walkedForward.add(cursor.id);
    chain.push(cursor);
    cursor = successorOf.get(cursor.id);
  }

  const yearById = new Map(years.map((year) => [year.id, year]));

  return chain.flatMap<ClassYearLink>((row) => {
    const schoolYear = yearById.get(row.school_year_id);
    return schoolYear === undefined
      ? []
      : [{ classId: row.id, className: row.name, schoolYear, isArchived: row.is_archived }];
  });
}

/**
 * Everyone ever enrolled in a class, with each enrolment.
 *
 * Includes those who have left, since a past year's class is nothing but people who have left: the
 * year closed every enrolment in it.
 */
export async function listClassStudents(
  client: Client,
  classId: Uuid,
): Promise<ClassStudentRow[]> {
  const rows = unwrap(
    await client
      .from('enrollments')
      .select('*, students!inner(*)')
      .eq('class_id', classId)
      .order('started_on'),
    'Loading the class roster',
  );

  return rows
    .map((row) => ({
      student: toStudent(embedded<Row<'students'>>(row.students)),
      enrollment: toEnrollment(embedded<Row<'enrollments'>>(row)),
    }))
    .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));
}
