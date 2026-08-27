import type {
  AttendanceStatus,
  DateOnly,
  PassRequest,
  PrepAttendance,
  PrepSession,
  SundayAttendance,
  Uuid,
} from '@/lib/data/types';
import type { PrepRoomAccess, WorkerPrepStanding } from '@/lib/data/repository';
import {
  toPassRequest,
  toPrepAttendance,
  toPrepSession,
  toSundayAttendance,
} from '@/lib/supabase/mappers';
import { GRANT_CUTOFF_HOUR_LAGOS, isPastGrantCutoff } from '@/lib/domain/passRequest';
import { embedded, unwrap, unwrapMaybe, type Client } from '@/lib/supabase/typed';
import { prepStanding, requireActingProfileId } from './shared';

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
 * Opens the session.
 *
 * Idempotent: starting one already under way returns it unchanged rather than resetting the clock,
 * so two administrators pressing it at once cannot move the start time.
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
 * Manual marking, for someone the room never saw. A record that came from the room itself is not
 * overwritten: presence is measured from webhook events, and letting a hand-entry replace it would
 * make the 20-minute rule negotiable.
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

  if (existing !== null) {
    if (existing.source === 'self_checkin' || existing.source === 'webhook') {
      throw new Error('Attendance recorded from the prep room cannot be changed by hand.');
    }

    const row = unwrap(
      await client
        .from('prep_attendance')
        .update({ status, marked_by: markedBy })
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
  const upcoming = unwrap(
    await client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .gte('session_date', on)
      .order('session_date')
      .limit(1),
    'Loading the next prep session',
  );

  if (upcoming[0] !== undefined) return toPrepSession(upcoming[0]);

  // Once the year's Thursdays have all passed, show the last one rather than nothing.
  const past = unwrap(
    await client
      .from('prep_sessions')
      .select('*')
      .eq('school_year_id', schoolYearId)
      .order('session_date', { ascending: false })
      .limit(1),
    'Loading the last prep session',
  );

  return past[0] === undefined ? null : toPrepSession(past[0]);
}

export async function getPrepRoomAccess(
  client: Client,
  profileId: Uuid,
  prepSessionId: Uuid,
): Promise<PrepRoomAccess | null> {
  const [sessionResult, profileResult] = await Promise.all([
    client.from('prep_sessions').select('*').eq('id', prepSessionId).maybeSingle(),
    client.from('profiles').select('id, is_always_remote').eq('id', profileId).maybeSingle(),
  ]);

  const session = unwrapMaybe(sessionResult, 'Loading the prep session');
  const profile = unwrapMaybe(profileResult, 'Loading the profile');
  if (session === null || profile === null) return null;

  const [requestResult, attendanceResult] = await Promise.all([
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

  const request = unwrapMaybe(requestResult, 'Loading your pass');
  const attendance = unwrapMaybe(attendanceResult, 'Loading your attendance');

  // Eligibility is decided here rather than in the browser: always-remote, a pass for this week, or
  // a session the whole workforce attends online.
  const canJoin =
    profile.is_always_remote || session.mode === 'combined' || request !== null;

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
export async function claimOnlineThursday(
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
    throw new Error('You attend online every week, so you never need to use one.');
  }
  if (standing.remaining <= 0) {
    throw new Error(
      'You have used all your online Thursdays. A Super Admin can open one more for you.',
    );
  }

  const row = unwrap(
    await client
      .from('pass_requests')
      .insert({
        prep_session_id: prepSessionId,
        profile_id: profileId,
        status: 'granted',
        consumed_allowance: true,
      })
      .select('*')
      .single(),
    'Taking an online Thursday',
  );

  return toPassRequest(row);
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
