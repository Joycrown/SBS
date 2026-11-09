import { today as lagosToday } from '@/lib/domain/clock';
import { MAX_CLASSWORK, MAX_PARTICIPATION } from '@/lib/domain/scoring';
import type { DateOnly, Profile, Uuid } from '@/lib/data/types';
import type { WorkerPrepStanding } from '@/lib/data/repository';
import type { PostgrestError } from '@supabase/supabase-js';
import { RepositoryError, unwrap, unwrapMaybe, type Client } from '@/lib/supabase/typed';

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

/**
 * How long a `serveStale` read may answer from an expired entry while a fresh copy loads behind it.
 *
 * Ten seconds alone meant the cache only ever helped the screen that seeded it: anyone who spent
 * longer than that on a page paid for the year and then the quarters again — two serial round trips
 * before the next screen could ask for anything of its own. Those rows change a few times a year,
 * and the shell holds the year for the whole tab anyway, so answering from the last copy and
 * refreshing behind it costs nothing anyone can see. Past this, the copy is old enough to wait for.
 */
const STALE_TTL_MS = 30 * 60_000;

interface CacheEntry {
  value: Promise<unknown>;
  storedAt: number;
  /** Set while a fresh copy loads behind a stale one, so a burst of reads starts one refresh. */
  isRefreshing?: boolean;
}

const referenceCaches = new WeakMap<object, Map<string, CacheEntry>>();

export interface CachedReadOptions {
  /**
   * Answer from an expired entry, up to `STALE_TTL_MS` old, while refreshing it in the background.
   * Only for rows that change rarely and whose writes call `invalidateReferenceCache`, so a change
   * made in this tab is never served stale.
   */
  serveStale?: boolean;
}

export function cachedRead<T>(
  client: Client,
  key: string,
  read: () => Promise<T>,
  options: CachedReadOptions = {},
): Promise<T> {
  let cache = referenceCaches.get(client);
  if (cache === undefined) {
    cache = new Map();
    referenceCaches.set(client, cache);
  }
  const entries = cache;

  const existing = entries.get(key);
  const age = existing === undefined ? Infinity : Date.now() - existing.storedAt;

  if (existing !== undefined && age < REFERENCE_TTL_MS) {
    return existing.value as Promise<T>;
  }

  if (existing !== undefined && options.serveStale === true && age < STALE_TTL_MS) {
    if (existing.isRefreshing !== true) {
      existing.isRefreshing = true;
      read().then(
        (value) => {
          // Unless an invalidation or a seed has replaced the entry meanwhile: that one is newer.
          if (entries.get(key) === existing) {
            entries.set(key, { value: Promise.resolve(value), storedAt: Date.now() });
          }
        },
        () => {
          // Kept as it was: a failed refresh is not a reason to throw away a copy that still works.
          existing.isRefreshing = false;
        },
      );
    }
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

/**
 * Files the acting profile's id, which the session bootstrap has already resolved.
 *
 * Without this the first save a person makes — the first mark on a Sunday register — waits on two
 * extra serial round trips first: `auth.getUser`, which goes to the auth server, and then the
 * profile lookup, both only to learn an id the shell already holds. Re-seeded on every bootstrap, so
 * someone signing in after another person on the same tab is recorded as themselves.
 */
export function seedActingProfileId(client: Client, profileId: Uuid): void {
  actingProfiles.set(client, Promise.resolve(profileId));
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
  // Exempt needs nothing read.
  if (profile.isAlwaysRemote) return standingFrom(profile, { allowance: 0, consumed: [] });

  return standingFrom(profile, await standingInputs(client, schoolYearId, profile.id));
}

/** What a standing is worked out from: the year's allowance, and the passes that spent it. */
export interface StandingInputs {
  allowance: number;
  consumed: ReadonlyArray<{ profile_id: Uuid }>;
}

/**
 * The reads behind a standing, in one round trip.
 *
 * Separate from the calculation so a caller can start them before it knows whose standings it
 * needs — the Workforce roster sends them alongside the query for the workforce itself, instead of
 * waiting for that list to come back first. Narrowed to one person when `profileId` is given.
 */
export async function standingInputs(
  client: Client,
  schoolYearId: Uuid,
  profileId?: Uuid,
): Promise<StandingInputs> {
  let passes = consumedPasses(client, schoolYearId);
  if (profileId !== undefined) passes = passes.eq('profile_id', profileId);

  const [allowance, consumed] = await Promise.all([
    yearAllowance(client, schoolYearId),
    passes,
  ]);

  return { allowance, consumed: unwrap(consumed, 'Counting passes used') };
}

/** One worker's standing, from inputs already read. */
export function standingFrom(
  profile: Pick<Profile, 'id' | 'isAlwaysRemote'>,
  inputs: StandingInputs,
): WorkerPrepStanding {
  if (profile.isAlwaysRemote) {
    return { profileId: profile.id, allowance: 0, used: 0, remaining: 0, isExempt: true };
  }

  const used = inputs.consumed.filter((row) => row.profile_id === profile.id).length;

  return {
    profileId: profile.id,
    allowance: inputs.allowance,
    used,
    remaining: Math.max(0, inputs.allowance - used),
    isExempt: false,
  };
}

/**
 * The year's free-Thursday allowance.
 *
 * Cached because `prepStanding`, `prepStandings` and the Workforce roster all read it, and it only
 * changes through `updateYearAllowances`, which drops the cache.
 */
async function yearAllowance(client: Client, schoolYearId: Uuid): Promise<number> {
  return cachedRead(client, `allowance:${schoolYearId}`, async () => {
    const row = unwrapMaybe(
      await client
        .from('school_years')
        .select('free_thursday_allowance')
        .eq('id', schoolYearId)
        .maybeSingle(),
      'Loading the allowance',
    );

    return row?.free_thursday_allowance ?? 0;
  });
}

/**
 * Passes that spent an allowance on one of the year's spendable Thursdays — any but a combined
 * session, which the whole workforce attends online.
 *
 * Filtered through the session it belongs to rather than by a list of session ids. The list had to
 * be fetched first, so every standing cost two round trips one after the other; the join lets this
 * go out alongside the allowance instead.
 */
function consumedPasses(client: Client, schoolYearId: Uuid) {
  return client
    .from('pass_requests')
    .select('profile_id, prep_sessions!inner(school_year_id, mode)')
    .eq('consumed_allowance', true)
    .eq('prep_sessions.school_year_id', schoolYearId)
    .neq('prep_sessions.mode', 'combined');
}

/** Standings for many workers at once, so a roster of 40 does not issue 80 queries. */
export async function prepStandings(
  client: Client,
  profiles: ReadonlyArray<Pick<Profile, 'id' | 'isAlwaysRemote'>>,
  schoolYearId: Uuid,
): Promise<Map<Uuid, WorkerPrepStanding>> {
  const standings = new Map<Uuid, WorkerPrepStanding>();
  if (profiles.length === 0) return standings;

  const inputs = await standingInputs(client, schoolYearId);
  for (const profile of profiles) standings.set(profile.id, standingFrom(profile, inputs));

  return standings;
}

/**
 * The most rows one request returns: PostgREST's `max_rows`, which Supabase sets to 1,000 unless a
 * project raises it, and which `supabase/config.toml` keeps.
 */
const PAGE_SIZE = 1000;

/**
 * Every row a read matches, however many there are.
 *
 * PostgREST returns at most `max_rows` rows a request and gives no sign when it stops short: the rest
 * of the read simply never arrives, and every total built on it comes out low. Whole-year reads
 * across the school pass that within weeks — a year's Sundays for every class, a year's absences, a
 * year of workforce attendance.
 *
 * Asks for the first page with an exact count and, only if there is more, for every remaining page at
 * once. A read that fits costs the one round trip it always did; a bigger one costs two, rather than
 * quietly losing rows.
 *
 * `page` builds a fresh request for a range, because the range is set on the request itself. It must
 * ask for `{ count: 'exact' }`, and order by a unique column so no row repeats or goes missing
 * between pages.
 *
 * Generic over the whole result rather than the row, for the reason `unwrap` is: inferring a row type
 * from `{ data: T[] | null }` collapses it to `never`.
 */
export async function readAll<
  Result extends { data: unknown; error: PostgrestError | null; count: number | null },
>(
  page: (from: number, to: number) => PromiseLike<Result>,
  context: string,
): Promise<NonNullable<Result['data']>> {
  const first = await page(0, PAGE_SIZE - 1);
  if (first.error !== null) throw new RepositoryError(context, first.error);

  const rows = [...((first.data ?? []) as unknown[])];
  const total = first.count ?? rows.length;
  // The server's own limit, should it be lower than ours, is however many the first page held.
  const size = rows.length;
  if (size === 0 || total <= size) return rows as NonNullable<Result['data']>;

  const rest = await Promise.all(
    Array.from({ length: Math.ceil((total - size) / size) }, (_, index) => {
      const from = size + index * size;
      return page(from, from + size - 1);
    }),
  );

  for (const result of rest) {
    if (result.error !== null) throw new RepositoryError(context, result.error);
    rows.push(...((result.data ?? []) as unknown[]));
  }

  return rows as NonNullable<Result['data']>;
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
