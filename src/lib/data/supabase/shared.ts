import { today as lagosToday } from '@/lib/domain/clock';
import { MAX_CLASSWORK, MAX_PARTICIPATION } from '@/lib/domain/scoring';
import type { DateOnly, Profile, Uuid } from '@/lib/data/types';
import type { WorkerPrepStanding } from '@/lib/data/repository';
import { unwrap, unwrapMaybe, type Client } from '@/lib/supabase/typed';

/** DECISIONS.md: the conversion call to action appears on a visitor's third visit. */
export const CONVERSION_THRESHOLD = 3;

export function clamp(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.trunc(value), max);
}

/** An absent student carries no marks: the database enforces this too, via a check constraint. */
export function scoresFor(
  attendance: string,
  participation: number,
  classwork: number,
): { participation: number; classwork: number } {
  if (attendance === 'absent') return { participation: 0, classwork: 0 };
  return {
    participation: clamp(participation, MAX_PARTICIPATION),
    classwork: clamp(classwork, MAX_CLASSWORK),
  };
}

/**
 * Today in the church's own timezone, the same source the screens use.
 *
 * Not `toISOString()`: that is UTC, and between midnight and 01:00 in Lagos it still reads as
 * yesterday. A register written in that hour would be dated to the wrong day.
 */
export function today(): DateOnly {
  return lagosToday();
}

/**
 * The acting profile, for columns like `recorded_by`. Cached per client because writes reference it
 * repeatedly and it cannot change within a request.
 */
const actingProfiles = new WeakMap<object, Promise<Uuid | null>>();

export function actingProfileId(client: Client): Promise<Uuid | null> {
  const cached = actingProfiles.get(client);
  if (cached !== undefined) return cached;

  const resolved = (async (): Promise<Uuid | null> => {
    const { data } = await client.auth.getUser();
    const authUserId = data.user?.id;
    if (authUserId === undefined) return null;

    const row = unwrapMaybe(
      await client.from('profiles').select('id').eq('auth_user_id', authUserId).maybeSingle(),
      'Identifying you',
    );
    return row?.id ?? null;
  })();

  actingProfiles.set(client, resolved);
  return resolved;
}

export async function requireActingProfileId(client: Client): Promise<Uuid> {
  const id = await actingProfileId(client);
  if (id === null) throw new Error('You must be signed in to make that change.');
  return id;
}

export async function requireActiveYearId(client: Client): Promise<Uuid> {
  const row = unwrapMaybe(
    await client.from('school_years').select('id').eq('status', 'active').maybeSingle(),
    'Loading the active school year',
  );
  if (row === null) throw new Error('There is no active school year. Set one up to begin.');
  return row.id;
}

/**
 * A worker's free-Thursday position for a year.
 *
 * Always-remote workers are exempt rather than allowanced: they are expected online every week, so
 * spending a pass would be meaningless. A combined session, which the whole workforce attends
 * online, costs nobody an allowance either.
 */
export async function prepStanding(
  client: Client,
  profile: Pick<Profile, 'id' | 'isAlwaysRemote'>,
  schoolYearId: Uuid,
): Promise<WorkerPrepStanding> {
  if (profile.isAlwaysRemote) {
    return { profileId: profile.id, allowance: 0, used: 0, remaining: 0, isExempt: true };
  }

  const year = unwrapMaybe(
    await client
      .from('school_years')
      .select('free_thursday_allowance')
      .eq('id', schoolYearId)
      .maybeSingle(),
    'Loading the allowance',
  );
  const allowance = year?.free_thursday_allowance ?? 0;

  const spendable = unwrap(
    await client
      .from('prep_sessions')
      .select('id')
      .eq('school_year_id', schoolYearId)
      .neq('mode', 'combined'),
    'Loading prep sessions',
  ).map((row) => row.id);

  if (spendable.length === 0) {
    return { profileId: profile.id, allowance, used: 0, remaining: allowance, isExempt: false };
  }

  const used = unwrap(
    await client
      .from('pass_requests')
      .select('id')
      .eq('profile_id', profile.id)
      .eq('consumed_allowance', true)
      .in('prep_session_id', spendable),
    'Counting passes used',
  ).length;

  return {
    profileId: profile.id,
    allowance,
    used,
    remaining: Math.max(0, allowance - used),
    isExempt: false,
  };
}

/** Standings for many workers at once, so a roster of 40 does not issue 80 queries. */
export async function prepStandings(
  client: Client,
  profiles: ReadonlyArray<Pick<Profile, 'id' | 'isAlwaysRemote'>>,
  schoolYearId: Uuid,
): Promise<Map<Uuid, WorkerPrepStanding>> {
  const standings = new Map<Uuid, WorkerPrepStanding>();
  if (profiles.length === 0) return standings;

  const year = unwrapMaybe(
    await client
      .from('school_years')
      .select('free_thursday_allowance')
      .eq('id', schoolYearId)
      .maybeSingle(),
    'Loading the allowance',
  );
  const allowance = year?.free_thursday_allowance ?? 0;

  const spendable = unwrap(
    await client
      .from('prep_sessions')
      .select('id')
      .eq('school_year_id', schoolYearId)
      .neq('mode', 'combined'),
    'Loading prep sessions',
  ).map((row) => row.id);

  const consumed =
    spendable.length === 0
      ? []
      : unwrap(
          await client
            .from('pass_requests')
            .select('profile_id')
            .eq('consumed_allowance', true)
            .in('prep_session_id', spendable),
          'Counting passes used',
        );

  for (const profile of profiles) {
    if (profile.isAlwaysRemote) {
      standings.set(profile.id, {
        profileId: profile.id,
        allowance: 0,
        used: 0,
        remaining: 0,
        isExempt: true,
      });
      continue;
    }

    const used = consumed.filter((row) => row.profile_id === profile.id).length;
    standings.set(profile.id, {
      profileId: profile.id,
      allowance,
      used,
      remaining: Math.max(0, allowance - used),
      isExempt: false,
    });
  }

  return standings;
}

/** Groups rows by a key, so a single query can be fanned out without repeated filtering. */
export function groupBy<T, K>(rows: readonly T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group === undefined) groups.set(key(row), [row]);
    else group.push(row);
  }
  return groups;
}

export function byName<T extends { fullName: string }>(a: T, b: T): number {
  return a.fullName.localeCompare(b.fullName);
}
