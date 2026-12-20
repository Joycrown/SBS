import type {
  AttendanceStatus,
  DateOnly,
  PassRequest,
  PrepAttendance,
  PrepSession,
  PrepSessionMode,
  Profile,
  SundayAttendance,
  Uuid,
} from '@/lib/data/types';
import type { PrepRoomAccess, WorkerPrepStanding } from '@/lib/data/repository';
import {
  toPassRequest,
  toPrepAttendance,
  toPrepSession,
  toProfile,
  toSundayAttendance,
} from '@/lib/supabase/mappers';
import { PREP_MARKING_CLOSED_MESSAGE } from '@/lib/domain/attendanceWindow';
import { addDays, formatDate, isDateOnly, isSunday } from '@/lib/domain/calendar';
import { GRANT_CUTOFF_HOUR_LAGOS, isPastGrantCutoff } from '@/lib/domain/passRequest';
import {
  embedded,
  RepositoryError,
  unwrap,
  unwrapMaybe,
  type Client,
  type Row,
} from '@/lib/supabase/typed';
import {
  prepStanding,
  requireActingProfileId,
  standingFrom,
  standingInputs,
  today,
} from './shared';

export async function listPrepSessions(
  client: Client,
  schoolYearId: Uuid,
): Promise<PrepSession[]> {
  const rows = unwrap(
    await client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .order('session_date'),
    'Loading prep sessions',
  );

  return rows.map(toPrepSession);
}

export async function getPrepSession(
  client: Client,
  prepSessionId: Uuid,
): Promise<PrepSession | null> {
  const row = unwrapMaybe(
    await client.from('prep_sessions').select('*').eq('id', prepSessionId).maybeSingle(),
    'Loading the prep session',
  );
  return row === null ? null : toPrepSession(row);
}

/**
 * Opens the session, or opens it again after it was ended.
 *
 * Idempotent: starting one already under way returns it unchanged rather than resetting the clock,
 * so two administrators pressing it at once cannot move the start time.
 *
 * Starting again is allowed only on the Thursday itself. A class ended too early, or ended by
 * mistake, can be picked up again that evening; a past Thursday's class is over.
 */
export async function startPrepSession(
  client: Client,
  prepSessionId: Uuid,
): Promise<PrepSession> {
  const existing = unwrapMaybe(
    await client.from('prep_sessions').select('*').eq('id', prepSessionId).maybeSingle(),
    'Loading the prep session',
  );
  if (existing === null) throw new Error('That prep session could not be found.');
  if (existing.started_at !== null && existing.ended_at === null) {
    return toPrepSession(existing);
  }
  if (existing.session_date < today()) {
    throw new Error('That class day has passed, so its class cannot be started again.');
  }

  const startedBy = await requireActingProfileId(client);

  const row = unwrap(
    await client
      .from('prep_sessions')
      .update({
        started_at: new Date().toISOString(),
        started_by: startedBy,
        // Reopening a closed session clears the end, rather than leaving it ended and live at once.
        ended_at: null,
      })
      .eq('id', prepSessionId)
      .select('*')
      .single(),
    'Starting the prep session',
  );

  return toPrepSession(row);
}

export async function endPrepSession(
  client: Client,
  prepSessionId: Uuid,
): Promise<PrepSession> {
  const existing = unwrapMaybe(
    await client.from('prep_sessions').select('started_at').eq('id', prepSessionId).maybeSingle(),
    'Loading the prep session',
  );
  if (existing === null) throw new Error('That prep session could not be found.');
  if (existing.started_at === null) {
    throw new Error('That session has not been started, so there is nothing to end.');
  }

  const row = unwrap(
    await client
      .from('prep_sessions')
      .update({ ended_at: new Date().toISOString() })
      .eq('id', prepSessionId)
      .select('*')
      .single(),
    'Ending the prep session',
  );

  return toPrepSession(row);
}

/**
 * Moves a prep class between in person and online for the whole workforce.
 *
 * Online for everyone is the `combined` mode, which the rest of the app already honours: everyone
 * may join the room, the 4pm link email goes to the whole workforce, and nobody's free Thursdays are
 * touched. `consumedPasses` leaves combined classes out, so a pass already approved for this one
 * stops counting rather than having to be handed back — and counts again if it goes back to in
 * person.
 *
 * Requests still waiting for a decision are removed on the way to online, the same as declining
 * them: nobody needs to ask to attend a class that is online for everyone, and leaving them would
 * keep them in the Super Admin's queue and its badge.
 *
 * Only a class that has not happened yet. Changing a past one would change, after the fact, who was
 * expected in the room and whose allowance it spent.
 */
export async function setPrepSessionMode(
  client: Client,
  prepSessionId: Uuid,
  mode: Extract<PrepSessionMode, 'physical' | 'combined'>,
): Promise<PrepSession> {
  const existing = unwrapMaybe(
    await client.from('prep_sessions').select('session_date').eq('id', prepSessionId).maybeSingle(),
    'Loading the prep class',
  );
  if (existing === null) throw new Error('That prep class could not be found.');
  if (existing.session_date < today()) {
    throw new Error('That class has already happened, so it can no longer be changed.');
  }

  const row = unwrap(
    await client
      .from('prep_sessions')
      .update({ mode })
      .eq('id', prepSessionId)
      .select('*')
      .single(),
    'Saving the prep class',
  );

  if (mode === 'combined') {
    unwrap(
      await client
        .from('pass_requests')
        .delete()
        .eq('prep_session_id', prepSessionId)
        .eq('status', 'requested')
        .select('id'),
      'Clearing requests the class no longer needs',
    );
  }

  return toPrepSession(row);
}

/**
 * Adds a prep class on a day of the Super Admin's choosing, online for the whole workforce.
 *
 * For a week the Thursday cannot be held in person, or an extra class before a Sunday that needs
 * one. Created as `combined`, so it costs nobody a free Thursday and everyone may join the room.
 *
 * Any day but a Sunday. Sunday is teaching day, and the attendance screens read a Sunday as
 * Sunday's register, so a prep class there could never be marked. One class per date — the table is
 * unique on the date, school-wide — so a day that already has one is refused, with the reason.
 *
 * The quarter is the one the date falls in, counting the days before a quarter's first Sunday as
 * its own, the way its first Thursday is.
 */
export async function addPrepSession(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<PrepSession> {
  if (!isDateOnly(on)) throw new Error('Choose a date for the class.');
  if (isSunday(on)) {
    throw new Error('Sunday is teaching day. Choose another day for the prep class.');
  }
  if (on < today()) throw new Error('That day has passed. Choose today or a later day.');

  const [yearResult, quartersResult] = await Promise.all([
    client
      .from('school_years')
      .select('starts_on, ends_on')
      .eq('id', schoolYearId)
      .maybeSingle(),
    client
      .from('quarters')
      .select('id, starts_on, ends_on')
      .eq('school_year_id', schoolYearId)
      .order('ordinal'),
  ]);

  const year = unwrapMaybe(yearResult, 'Loading the school year');
  if (year === null) throw new Error('That school year could not be found.');

  // A week's grace before the first Sunday, for a class held in the days leading up to it.
  if (on < addDays(year.starts_on, -6) || on > year.ends_on) {
    throw new Error(
      `Choose a day within the school year, ${formatDate(year.starts_on)} to ${formatDate(year.ends_on)}.`,
    );
  }

  const quarter = unwrap(quartersResult, 'Loading the quarters').find(
    (row) => addDays(row.starts_on, -6) <= on && on <= row.ends_on,
  );

  try {
    const row = unwrap(
      await client
        .from('prep_sessions')
        .insert({
          school_year_id: schoolYearId,
          quarter_id: quarter?.id ?? null,
          session_date: on,
          mode: 'combined',
        })
        .select('*')
        .single(),
      'Adding the prep class',
    );

    return toPrepSession(row);
  } catch (error) {
    if (error instanceof RepositoryError && error.code === '23505') {
      throw new Error(
        `There is already a prep class on ${formatDate(on)}. Make that one online for everyone instead.`,
      );
    }
    throw error;
  }
}

/**
 * Takes a prep class off the calendar: one added by mistake, or a Thursday whose class has moved to
 * another day.
 *
 * Only before it has begun and before anyone has a record for it. A class with attendance is a
 * record of who was there, and is kept whatever else changes. The class's passes go with it — the
 * foreign key cascades — which hands back any free Thursday spent on it.
 */
export async function removePrepSession(client: Client, prepSessionId: Uuid): Promise<void> {
  const existing = unwrapMaybe(
    await client
      .from('prep_sessions')
      .select('session_date, started_at, prep_attendance(id)')
      .eq('id', prepSessionId)
      .maybeSingle(),
    'Loading the prep class',
  );
  if (existing === null) throw new Error('That prep class could not be found.');
  if (existing.session_date < today()) {
    throw new Error('That class has already happened, so it stays on the calendar.');
  }
  if (
    existing.started_at !== null ||
    embedded<Array<{ id: Uuid }>>(existing.prep_attendance).length > 0
  ) {
    throw new Error(
      'That class has already started, so it stays on the calendar as a record of who was there.',
    );
  }

  unwrap(
    await client.from('prep_sessions').delete().eq('id', prepSessionId).select('id'),
    'Removing the prep class',
  );
}

export async function listPrepAttendance(
  client: Client,
  prepSessionId: Uuid,
): Promise<PrepAttendance[]> {
  const rows = unwrap(
    await client.from('prep_attendance').select('*').eq('prep_session_id', prepSessionId),
    'Loading prep attendance',
  );

  return rows.map(toPrepAttendance);
}

/**
 * One Thursday found by its date, with its attendance and its passes nested inside, in one round trip.
 *
 * The Workforce screen's marking used to list the year's sessions to find today's, and only then ask
 * for that session's records and passes: two round trips, on the screen the attendance admin works
 * from while the class is under way.
 */
export async function getPrepDay(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<{ session: PrepSession; attendance: PrepAttendance[]; passes: PassRequest[] } | null> {
  const row = unwrapMaybe(
    await client
      .from('prep_sessions')
      .select('*, prep_attendance(*), pass_requests(*)')
      .eq('school_year_id', schoolYearId)
      .eq('session_date', on)
      .maybeSingle(),
    'Loading the prep session',
  );
  if (row === null) return null;

  return {
    session: toPrepSession(row),
    attendance: embedded<Array<Row<'prep_attendance'>>>(row.prep_attendance).map(
      toPrepAttendance,
    ),
    passes: embedded<Array<Row<'pass_requests'>>>(row.pass_requests).map(toPassRequest),
  };
}

/**
 * Marking by hand: everyone on site, and anyone online the prep room failed to record correctly.
 *
 * A record the room made can be replaced. It used to be refused, so the 20-minute rule could not be
 * argued with, but the room can be wrong — a "left the room" event that never arrives leaves someone
 * absent at 0 minutes — and there was no way to put that right. The record becomes a manual one, and
 * the webhook leaves manual records alone, so the correction is not undone by the next room event.
 * The room's minutes are kept on the row, so what it measured is still on record.
 */
export async function markPrepAttendance(
  client: Client,
  prepSessionId: Uuid,
  profileId: Uuid,
  status: AttendanceStatus,
): Promise<PrepAttendance> {
  const existing = unwrapMaybe(
    await client
      .from('prep_attendance')
      .select('*')
      .eq('prep_session_id', prepSessionId)
      .eq('profile_id', profileId)
      .maybeSingle(),
    'Loading prep attendance',
  );

  const markedBy = await requireActingProfileId(client);

  try {
    if (existing !== null) {
      const row = unwrap(
        await client
          .from('prep_attendance')
          .update({ status, marked_by: markedBy, source: 'manual' })
          .eq('id', existing.id)
          .select('*')
          .single(),
        'Saving prep attendance',
      );

      return toPrepAttendance(row);
    }

    const row = unwrap(
      await client
        .from('prep_attendance')
        .insert({
          prep_session_id: prepSessionId,
          profile_id: profileId,
          status,
          minutes_present: 0,
          free_thursday_used: false,
          source: 'manual',
          marked_by: markedBy,
        })
        .select('*')
        .single(),
      'Saving prep attendance',
    );

    return toPrepAttendance(row);
  } catch (error) {
    /*
     * Refused by the database's close (migrations 0029 and 0031): 7:30pm on the Thursday for an
     * attendance admin. A screen open across it can still send one in the seconds before it greys
     * itself out. An insert is refused outright (42501); an update finds no row it may change
     * (PGRST116). Either way the person needs the reason, not a permission error.
     */
    if (error instanceof RepositoryError && (error.code === '42501' || error.code === 'PGRST116')) {
      throw new Error(PREP_MARKING_CLOSED_MESSAGE);
    }
    throw error;
  }
}

export async function getPrepStanding(
  client: Client,
  profileId: Uuid,
  schoolYearId: Uuid,
): Promise<WorkerPrepStanding> {
  const profile = unwrapMaybe(
    await client.from('profiles').select('id, is_always_remote').eq('id', profileId).maybeSingle(),
    'Loading the profile',
  );

  if (profile === null) {
    return { profileId, allowance: 0, used: 0, remaining: 0, isExempt: false };
  }

  return prepStanding(
    client,
    { id: profile.id, isAlwaysRemote: profile.is_always_remote },
    schoolYearId,
  );
}

export async function listPassRequests(
  client: Client,
  prepSessionId: Uuid,
): Promise<PassRequest[]> {
  const rows = unwrap(
    await client.from('pass_requests').select('*').eq('prep_session_id', prepSessionId),
    'Loading pass requests',
  );

  return rows.map(toPassRequest);
}

export async function getNextPrepSession(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<PrepSession | null> {
  /*
   * Once the year's Thursdays have all passed, the last one is shown rather than nothing.
   *
   * Both are asked for at once. The fallback used to be sent only after the first came back empty,
   * which is every request from the year's last Thursday onwards; it is one row, and every prep
   * screen opens by waiting on this.
   */
  const [upcomingResult, lastResult] = await Promise.all([
    client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .gte('session_date', on)
      .order('session_date')
      .limit(1),
    client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .order('session_date', { ascending: false })
      .limit(1),
  ]);

  const upcoming = unwrap(upcomingResult, 'Loading the next prep session');
  if (upcoming[0] !== undefined) return toPrepSession(upcoming[0]);

  const last = unwrap(lastResult, 'Loading the last prep session');
  return last[0] === undefined ? null : toPrepSession(last[0]);
}

export async function getPrepRoomAccess(
  client: Client,
  profileId: Uuid,
  prepSessionId: Uuid,
): Promise<PrepRoomAccess | null> {
  // All four at once: each is keyed on the ids passed in, so none waits on another. Only the
  // standing below has to wait, for the session's year.
  const [sessionResult, profileResult, requestResult, attendanceResult] = await Promise.all([
    client.from('prep_sessions').select('*').eq('id', prepSessionId).maybeSingle(),
    // Roles alongside, to let a Super Admin in to start the class.
    client
      .from('profiles')
      .select('id, is_always_remote, profile_roles(role)')
      .eq('id', profileId)
      .maybeSingle(),
    client
      .from('pass_requests')
      .select('*')
      .eq('prep_session_id', prepSessionId)
      .eq('profile_id', profileId)
      .maybeSingle(),
    client
      .from('prep_attendance')
      .select('*')
      .eq('prep_session_id', prepSessionId)
      .eq('profile_id', profileId)
      .maybeSingle(),
  ]);

  const session = unwrapMaybe(sessionResult, 'Loading the prep session');
  const profile = unwrapMaybe(profileResult, 'Loading the profile');
  if (session === null || profile === null) return null;

  const request = unwrapMaybe(requestResult, 'Loading your pass');
  const attendance = unwrapMaybe(attendanceResult, 'Loading your attendance');

  /*
   * Eligibility is decided here rather than in the browser: always-remote, an approved pass for this
   * week, or a session the whole workforce attends online — or a Super Admin, who hosts it.
   *
   * The status is checked, not merely the row's existence. A request awaiting approval is a row in
   * this table too, and letting one through would make the approval step decorative.
   *
   * A Super Admin is let in whatever else is true. Only they can start the class, and the button is
   * in the room, so leaving them out meant that on an ordinary Thursday nobody could open it. They
   * use no allowance doing so: they are hosting, not attending online.
   */
  const isApproved =
    request !== null && (request.status === 'granted' || request.status === 'consumed');
  const isHost = embedded<Array<{ role: string }>>(profile.profile_roles).some(
    (row) => row.role === 'super_admin',
  );

  const canJoin =
    isHost || profile.is_always_remote || session.mode === 'combined' || isApproved;

  return {
    session: toPrepSession(session),
    standing: await prepStanding(
      client,
      { id: profile.id, isAlwaysRemote: profile.is_always_remote },
      session.school_year_id,
    ),
    request: request === null ? null : toPassRequest(request),
    attendance: attendance === null ? null : toPrepAttendance(attendance),
    canJoin,
  };
}

/**
 * Takes one of the worker's own online Thursdays.
 *
 * Nothing is approved: the allowance is theirs, so this records the decision rather than asking for
 * one. `granted` on creation, because it is granted the moment it is made.
 */
export async function requestOnlineThursday(
  client: Client,
  prepSessionId: Uuid,
  profileId: Uuid,
): Promise<PassRequest> {
  const session = unwrapMaybe(
    await client
      .from('prep_sessions')
      .select('school_year_id, mode')
      .eq('id', prepSessionId)
      .maybeSingle(),
    'Loading the prep session',
  );
  if (session === null) throw new Error('That prep session could not be found.');
  if (session.mode === 'combined') {
    throw new Error('The whole workforce is online this week, so you do not need to use one.');
  }

  const standing = await getPrepStanding(client, profileId, session.school_year_id);
  if (standing.isExempt) {
    throw new Error('You attend online every week, so you never need to ask.');
  }

  /*
   * Inserted as `requested`, not `granted`. The worker is asking; a Super Admin decides.
   *
   * `consumed_allowance` is left at its default of true and settled on approval, when the worker's
   * remaining allowance is known. Deciding it here would be a guess: they may spend the allowance
   * between asking and being approved.
   *
   * A spent allowance is not refused. Someone with none left may still ask, and the approval step
   * decides whether to open an extra for them.
   */
  const row = unwrap(
    await client
      .from('pass_requests')
      .insert({
        prep_session_id: prepSessionId,
        profile_id: profileId,
        status: 'requested',
        consumed_allowance: true,
      })
      .select('*')
      .single(),
    'Requesting an online Thursday',
  );

  return toPassRequest(row);
}

/**
 * Approves a request, deciding on the way whether it costs the worker an allowance.
 *
 * An approval for someone with Thursdays of their own spends one. For someone with none left it is
 * an extra, which costs no allowance and counts against the approving administrator's weekly cap —
 * the same cap the old grant flow enforced, and still enforced by a trigger rather than trusted here.
 */
export async function approvePassRequest(
  client: Client,
  requestId: Uuid,
  approvedBy: Uuid,
): Promise<PassRequest> {
  const request = unwrapMaybe(
    await client
      .from('pass_requests')
      .select('id, status, profile_id, prep_session_id, prep_sessions!inner(session_date, school_year_id)')
      .eq('id', requestId)
      .maybeSingle(),
    'Loading the request',
  );
  if (request === null) throw new Error('That request could not be found.');
  if (request.status !== 'requested') {
    throw new Error('That request has already been decided.');
  }

  const session = embedded<{ session_date: string; school_year_id: Uuid }>(request.prep_sessions);

  if (isPastGrantCutoff(session.session_date)) {
    throw new Error(
      `Approvals close at ${GRANT_CUTOFF_HOUR_LAGOS}:00 on the day of the session. This Thursday is closed.`,
    );
  }

  const standing = await getPrepStanding(client, request.profile_id, session.school_year_id);
  const isExtra = standing.remaining <= 0;

  const row = unwrap(
    await client
      .from('pass_requests')
      .update({
        status: 'granted',
        consumed_allowance: !isExtra,
        // Recorded only for an extra: that is what the per-administrator cap counts, and the
        // trigger enforcing it keys off this column being set.
        granted_by: isExtra ? approvedBy : null,
      })
      .eq('id', requestId)
      .eq('status', 'requested')
      .select('*')
      .single(),
    'Approving the request',
  );

  return toPassRequest(row);
}

/**
 * Declines a request by removing it.
 *
 * Deleted rather than kept as a status: the unique key is one row per worker per session, so a
 * declined row would block them asking again after a conversation. Nothing is lost — the audit log
 * records the deletion.
 */
export async function declinePassRequest(client: Client, requestId: Uuid): Promise<void> {
  unwrap(
    await client
      .from('pass_requests')
      .delete()
      .eq('id', requestId)
      .eq('status', 'requested')
      .select('id'),
    'Declining the request',
  );
}

/** Requests awaiting a decision for one Thursday, for the Super Admin's queue. */
export async function listPendingPassRequests(
  client: Client,
  prepSessionId: Uuid,
  schoolYearId?: Uuid,
): Promise<Array<{ request: PassRequest; profile: Profile; remaining: number }>> {
  // With the year named, the allowances' reads go out alongside the requests rather than after them.
  const [rowResult, namedYearInputs] = await Promise.all([
    client
      .from('pass_requests')
      /*
       * The relationship is named, not left to be inferred.
       *
       * `pass_requests` has two foreign keys to `profiles` — the worker who asked, and the
       * administrator who approved an extra — so a bare `profiles!inner(*)` is ambiguous and
       * PostgREST refuses the query outright. This one wants the worker.
       */
      .select(
        '*, profiles!pass_requests_profile_id_fkey!inner(*), prep_sessions!inner(school_year_id)',
      )
      .eq('prep_session_id', prepSessionId)
      .eq('status', 'requested')
      .order('requested_at'),
    schoolYearId === undefined ? Promise.resolve(null) : standingInputs(client, schoolYearId),
  ]);

  const rows = unwrap(rowResult, 'Loading pass requests');
  if (rows.length === 0) return [];

  const sessionYearId = embedded<{ school_year_id: Uuid }>(rows[0]?.prep_sessions).school_year_id;
  const profiles = rows.map((row) => toProfile(embedded<Row<'profiles'>>(row.profiles)));
  // Checked against the Thursday's own year rather than trusted, and read now if they differ.
  const inputs =
    namedYearInputs !== null && sessionYearId === schoolYearId
      ? namedYearInputs
      : await standingInputs(client, sessionYearId);

  return rows.map((row, index) => {
    const profile = profiles[index];
    return {
      request: toPassRequest(row),
      // Index-safe: profiles is built from the same array in the same order.
      profile: profile as Profile,
      remaining: profile === undefined ? 0 : standingFrom(profile, inputs).remaining,
    };
  });
}

/**
 * Gives back an unspent claim.
 *
 * Only the worker's own claim, and only before they have attended on it: an administrator's grant is
 * not theirs to remove, which the delete policy also enforces.
 */
export async function releaseOnlineThursday(
  client: Client,
  prepSessionId: Uuid,
  profileId: Uuid,
): Promise<void> {
  const attendance = unwrapMaybe(
    await client
      .from('prep_attendance')
      .select('id')
      .eq('prep_session_id', prepSessionId)
      .eq('profile_id', profileId)
      .maybeSingle(),
    'Checking your attendance',
  );
  if (attendance !== null) {
    throw new Error('Your attendance for this Thursday is already recorded.');
  }

  unwrap(
    await client
      .from('pass_requests')
      .delete()
      .eq('prep_session_id', prepSessionId)
      .eq('profile_id', profileId)
      .is('granted_by', null)
      .select('id'),
    'Releasing the online Thursday',
  );
}

/**
 * Opens a Thursday for someone who has used all of their own.
 *
 * The cap is per administrator, so appointing more administrators does not widen it for any one of
 * them. A database trigger enforces the same limit; this is here for a message worth reading.
 */
export async function grantExtraPass(
  client: Client,
  prepSessionId: Uuid,
  profileId: Uuid,
  grantedBy: Uuid,
): Promise<PassRequest> {
  const session = unwrapMaybe(
    await client
      .from('prep_sessions')
      .select('session_date, school_year_id, school_years!inner(weekly_grant_allowance)')
      .eq('id', prepSessionId)
      .maybeSingle(),
    'Loading the prep session',
  );
  if (session === null) throw new Error('That prep session could not be found.');

  if (isPastGrantCutoff(session.session_date)) {
    throw new Error(
      `Grants close at ${GRANT_CUTOFF_HOUR_LAGOS}:00 on the day of the session. This Thursday is closed.`,
    );
  }

  const allowance = embedded<{ weekly_grant_allowance: number }>(
    session.school_years,
  ).weekly_grant_allowance;

  if ((await countAdminGrants(client, prepSessionId, grantedBy)) >= allowance) {
    throw new Error(`You have granted your ${allowance} for this Thursday.`);
  }

  // A grant is for someone who has run out; anyone with their own left should use one.
  const standing = await getPrepStanding(client, profileId, session.school_year_id);
  if (!standing.isExempt && standing.remaining > 0) {
    throw new Error(
      `They still have ${standing.remaining} of their own online Thursdays to use.`,
    );
  }

  const row = unwrap(
    await client
      .from('pass_requests')
      .insert({
        prep_session_id: prepSessionId,
        profile_id: profileId,
        status: 'granted',
        consumed_allowance: false,
        granted_by: grantedBy,
      })
      .select('*')
      .single(),
    'Granting the pass',
  );

  return toPassRequest(row);
}

export async function countAdminGrants(
  client: Client,
  prepSessionId: Uuid,
  grantedBy: Uuid,
): Promise<number> {
  return unwrap(
    await client
      .from('pass_requests')
      .select('id')
      .eq('prep_session_id', prepSessionId)
      .eq('granted_by', grantedBy),
    'Counting your grants',
  ).length;
}

export async function countWeeklyGrants(client: Client, prepSessionId: Uuid): Promise<number> {
  return unwrap(
    await client
      .from('pass_requests')
      .select('id')
      .eq('prep_session_id', prepSessionId)
      .not('granted_by', 'is', null),
    'Counting granted passes',
  ).length;
}

export async function listSundayAttendance(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<SundayAttendance[]> {
  const rows = unwrap(
    await client
      .from('sunday_attendance')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .eq('session_date', on),
    'Loading Sunday attendance',
  );

  return rows.map(toSundayAttendance);
}

export async function markSundayAttendance(
  client: Client,
  schoolYearId: Uuid,
  profileId: Uuid,
  on: DateOnly,
  status: AttendanceStatus,
): Promise<SundayAttendance> {
  const markedBy = await requireActingProfileId(client);

  const row = unwrap(
    await client
      .from('sunday_attendance')
      .upsert(
        {
          school_year_id: schoolYearId,
          profile_id: profileId,
          session_date: on,
          status,
          marked_by: markedBy,
        },
        { onConflict: 'profile_id,session_date' },
      )
      .select('*')
      .single(),
    'Saving Sunday attendance',
  );

  return toSundayAttendance(row);
}

/**
 * How many requests are waiting on a decision for the next Thursday.
 *
 * Counted rather than fetched: the sidebar badge needs a number, and loading every pending row with
 * its profile to take `.length` would pull the whole queue on every screen.
 */
export async function countPendingPassRequests(
  client: Client,
  schoolYearId: Uuid,
  on: DateOnly,
): Promise<number> {
  /*
   * The Thursday `getNextPrepSession` would choose — the next, else the last — with its waiting
   * requests counted in the same query. Finding the session and then counting its requests were two
   * round trips on every page a Super Admin opens, three once the year's Thursdays had passed. The
   * filter on the embed narrows what is counted, not which session comes back.
   */
  const [upcomingResult, lastResult] = await Promise.all([
    client
      .from('prep_sessions')
      .select('id, pass_requests(count)')
      .eq('school_year_id', schoolYearId)
      .gte('session_date', on)
      .eq('pass_requests.status', 'requested')
      .order('session_date')
      .limit(1),
    client
      .from('prep_sessions')
      .select('id, pass_requests(count)')
      .eq('school_year_id', schoolYearId)
      .eq('pass_requests.status', 'requested')
      .order('session_date', { ascending: false })
      .limit(1),
  ]);

  const session =
    unwrap(upcomingResult, 'Counting pass requests')[0] ??
    unwrap(lastResult, 'Counting pass requests')[0];
  if (session === undefined) return 0;

  // An embedded count arrives as a one-element list, `[{ count }]`.
  return embedded<Array<{ count: number }>>(session.pass_requests)[0]?.count ?? 0;
}
