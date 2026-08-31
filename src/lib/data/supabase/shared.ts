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
 * Reference data cached briefly against the client that fetched it.
 *
 * Every round trip to Supabase costs ~185ms regardless of how little it asks for, and the tables are
 * tiny — so what makes a screen slow is the *number* of trips, not the SQL. Several of those trips
 * fetch the same handful of rows: most screens open by awaiting the active school year before they
 * can issue anything else, and helpers like `prepStandings` re-fetch the year their caller just had.
 *
 * Two deliberate constraints:
 *
 * Keyed on the client, not a module variable. A module variable is shared by every request a server
 * handles, and would serve rows one person read under their RLS context to the next.
 *
 * Expiring, because the browser client is a singleton that lives as long as the tab. Without a TTL,
 * a Super Admin who activates a new school year would keep seeing the old one in every open tab
 * until they reloaded. Ten seconds is long enough to collapse one screen's burst of reads into a
 * single trip and short enough that no one notices staleness.
 *
 * Only for rows a screen reads but never writes. Anything written and read back must not be cached,
 * or the save appears to do nothing.
 */
const REFERENCE_TTL_MS = 10_000;

interface CacheEntry {
  value: Promise<unknown>;
  storedAt: number;
}

const referenceCaches = new WeakMap<object, Map<string, CacheEntry>>();

export function cachedRead<T>(client: Client, key: string, read: () => Promise<T>): Promise<T> {
  let cache = referenceCaches.get(client);
  if (cache === undefined) {
    cache = new Map();
    referenceCaches.set(client, cache);
  }
  const entries = cache;

  const existing = entries.get(key);
  if (existing !== undefined && Date.now() - existing.storedAt < REFERENCE_TTL_MS) {
    return existing.value as Promise<T>;
  }

  // The promise is stored, not the resolved value, so concurrent callers share one in-flight
  // request rather than each starting their own before the first resolves.
  const pending = read().catch((error: unknown) => {
    // A failure must not be remembered, or one dropped connection breaks the screen until reload.
    entries.delete(key);
    throw error;
  });
  entries.set(key, { value: pending, storedAt: Date.now() });
  return pending;
}

/**
 * Files a row the caller already holds, so the next `cachedRead` for it costs nothing.
 *
 * `session_bootstrap` returns the active year and the current quarter as part of its one round trip,
 * but it does not go through `cachedRead`, so without this the first screen to call
 * `getActiveSchoolYear` would fetch a row the shell was already holding. Seeding it here is what
 * makes that call free rather than merely cached from the second caller onwards.
 *
 * Same constraint as `cachedRead`: only for rows a screen reads but never writes.
 */
export function seedCachedRead<T>(client: Client, key: string, value: T): void {
  let cache = referenceCaches.get(client);
  if (cache === undefined) {
    cache = new Map();
    referenceCaches.set(client, cache);
  }

  cache.set(key, { value: Promise.resolve(value), storedAt: Date.now() });
}

/** Drops cached reference data, so a write that changes it is visible immediately. */
export function invalidateReferenceCache(client: Client): void {
  referenceCaches.delete(client);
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

  const { allowance, spendable } = await passContext(client, schoolYearId);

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

/**
 * The year's spendable Thursdays and its allowance — the two reads every standing needs.
 *
 * Cached together because they are read by `prepStanding`, `prepStandings` and the Workforce roster,
 * which would otherwise each pay two round trips for the same unchanging rows.
 */
async function passContext(
  client: Client,
  schoolYearId: Uuid,
): Promise<{ allowance: number; spendable: Uuid[] }> {
  return cachedRead(client, `passContext:${schoolYearId}`, async () => {
    // Parallel, not sequential: neither depends on the other, so this costs one round trip.
    const [yearResult, sessionResult] = await Promise.all([
      client
        .from('school_years')
        .select('free_thursday_allowance')
        .eq('id', schoolYearId)
        .maybeSingle(),
      client
        .from('prep_sessions')
        .select('id')
        .eq('school_year_id', schoolYearId)
        .neq('mode', 'combined'),
    ]);

    return {
      allowance: unwrapMaybe(yearResult, 'Loading the allowance')?.free_thursday_allowance ?? 0,
      spendable: unwrap(sessionResult, 'Loading prep sessions').map((row) => row.id),
    };
  });
}

/** Standings for many workers at once, so a roster of 40 does not issue 80 queries. */
export async function prepStandings(
  client: Client,
  profiles: ReadonlyArray<Pick<Profile, 'id' | 'isAlwaysRemote'>>,
  schoolYearId: Uuid,
): Promise<Map<Uuid, WorkerPrepStanding>> {
  const standings = new Map<Uuid, WorkerPrepStanding>();
  if (profiles.length === 0) return standings;

  const { allowance, spendable } = await passContext(client, schoolYearId);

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
