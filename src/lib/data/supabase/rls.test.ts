import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SupabaseRepository } from './repository';
import type { Client } from '@/lib/supabase/typed';
import type { Uuid } from '@/lib/data/types';

/**
 * Proves row level security restricts a class teacher, which is the half a Super Admin can never
 * demonstrate: their policies short-circuit, so every read succeeding tells us nothing.
 *
 *   SBS_INTEGRATION=1 SBS_TEST_PHONE=… SBS_TEST_PASSWORD=… npx vitest run rls
 *
 * Creates a teacher assigned to one class, then asserts what they cannot reach. Staging only.
 */

function loadEnv(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match?.[1] === undefined || match[2] === undefined) continue;
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      if (value !== '') values[match[1]] = value;
    }
  } catch {
    // No file: fall back to the ambient environment.
  }
  return values;
}

const env = { ...loadEnv('.env.local'), ...process.env };
const enabled = env.SBS_INTEGRATION === '1';

const TIMEOUT = 40_000;
const PASSWORD = 'TeacherRls2026x';

interface Fixture {
  profileId: Uuid;
  authUserId: string;
  ownClassId: Uuid;
  otherClassId: Uuid;
  ownSessionId: Uuid;
  otherSessionId: Uuid;
  ownStudentId: Uuid;
  otherStudentId: Uuid;
  closedSessionId: Uuid | null;
  futureSessionId: Uuid | null;
  prepSessionId: Uuid;
}

/** The database's open-marking switch before the run, put back afterwards. */
interface SavedPolicy {
  is_open: boolean;
  reason: string;
}

describe.skipIf(!enabled)('Row level security for a class teacher', () => {
  let admin: SupabaseClient;
  let teacher: SupabaseRepository;
  let raw: SupabaseClient;
  let fixture: Fixture;
  let savedPolicy: SavedPolicy | null = null;

  /*
   * Flips the database's open-marking switch for one test. The run is against staging, where it is
   * normally on, so each test says which rule it is proving rather than inheriting whatever is set.
   */
  async function setOpenMarking(isOpen: boolean): Promise<void> {
    await admin.from('marking_policy').delete().eq('id', true);
    if (isOpen) {
      await admin.from('marking_policy').insert({ is_open: true, reason: 'rls.test.ts' });
    }
  }

  beforeAll(async () => {
    const url = env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY!;
    const transport = { transport: (() => undefined) as never };

    admin = createClient(url, serviceKey, {
      auth: { persistSession: false },
      realtime: transport,
    });

    const year = (await admin
      .from('school_years')
      .select('id, starts_on')
      .eq('status', 'active')
      .single()) as { data: { id: Uuid; starts_on: string } | null };

    if (year.data === null) throw new Error('No active school year');

    const classes = (await admin
      .from('classes')
      .select('id, category_id')
      .eq('school_year_id', year.data.id)
      .limit(2)) as { data: Array<{ id: Uuid; category_id: Uuid }> | null };

    if ((classes.data?.length ?? 0) < 2) {
      throw new Error('Needs at least two classes; run setup-school-year first');
    }

    const [own, other] = classes.data!;
    const stamp = String(Date.now()).slice(-7);
    const email = `rls.teacher.${stamp}@example.invalid`;

    const created = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    const authUserId = created.data.user!.id;

    const profile = (await admin
      .from('profiles')
      .insert({
        auth_user_id: authUserId,
        full_name: 'RLS Test Teacher',
        phone: `0709${stamp}`,
        email,
      })
      .select('id')
      .single()) as { data: { id: Uuid } };

    const profileId = profile.data.id;

    await admin.from('profile_roles').insert({ profile_id: profileId, role: 'workforce' });
    await admin.from('class_assignments').insert({
      profile_id: profileId,
      class_id: own!.id,
      school_year_id: year.data.id,
      position: 'teacher',
    });

    // A student in each class, so "cannot read another class" has something to fail to read.
    const students = (await admin
      .from('students')
      .insert([
        { student_code: `SBS-RLS-A-${stamp}`, full_name: 'RLS Own Student', gender: 'male' },
        { student_code: `SBS-RLS-B-${stamp}`, full_name: 'RLS Other Student', gender: 'female' },
      ])
      .select('id')) as { data: Array<{ id: Uuid }> };

    await admin.from('enrollments').insert([
      {
        student_id: students.data[0]!.id,
        class_id: own!.id,
        school_year_id: year.data.id,
        started_on: year.data.starts_on,
      },
      {
        student_id: students.data[1]!.id,
        class_id: other!.id,
        school_year_id: year.data.id,
        started_on: year.data.starts_on,
      },
    ]);

    const today = new Date().toISOString().slice(0, 10);

    // The most recent Sunday that has happened, marked below with open marking switched on.
    const openSessions = (await admin
      .from('class_sessions')
      .select('id, class_id, session_date')
      .in('class_id', [own!.id, other!.id])
      .lte('session_date', today)
      .order('session_date', { ascending: false })
      .limit(20)) as { data: Array<{ id: Uuid; class_id: Uuid; session_date: string }> };

    const ownSession = openSessions.data.find((row) => row.class_id === own!.id)!;
    const otherSession = openSessions.data.find((row) => row.class_id === other!.id)!;

    // Any Sunday before today, which the 10:15 rule has closed whatever the time.
    const closed = openSessions.data.find(
      (row) => row.class_id === own!.id && row.session_date < today,
    );

    // A Sunday at least two days off, so Lagos running an hour ahead of UTC can never make it today.
    const twoDaysOut = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const future = (await admin
      .from('class_sessions')
      .select('id')
      .eq('class_id', own!.id)
      .gte('session_date', twoDaysOut)
      .order('session_date')
      .limit(1)
      .maybeSingle()) as { data: { id: Uuid } | null };

    const previous = (await admin
      .from('marking_policy')
      .select('is_open, reason')
      .maybeSingle()) as { data: SavedPolicy | null };
    savedPolicy = previous.data;

    const prep = (await admin
      .from('prep_sessions')
      .select('id')
      .eq('school_year_id', year.data.id)
      .order('session_date')
      .limit(1)
      .single()) as { data: { id: Uuid } };

    fixture = {
      profileId,
      authUserId,
      ownClassId: own!.id,
      otherClassId: other!.id,
      ownSessionId: ownSession.id,
      otherSessionId: otherSession.id,
      ownStudentId: students.data[0]!.id,
      otherStudentId: students.data[1]!.id,
      closedSessionId: closed?.id ?? null,
      futureSessionId: future.data?.id ?? null,
      prepSessionId: prep.data.id,
    };

    const grant = (await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    }).then((response) => response.json())) as { access_token?: string };

    raw = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${grant.access_token!}` } },
      realtime: transport,
    });

    teacher = new SupabaseRepository(raw as unknown as Client);
  });

  afterAll(async () => {
    if (admin !== undefined) {
      await admin.from('marking_policy').delete().eq('id', true);
      if (savedPolicy !== null) await admin.from('marking_policy').insert(savedPolicy);
    }

    if (fixture === undefined) return;

    await admin.from('students').delete().in('id', [fixture.ownStudentId, fixture.otherStudentId]);
    await admin.from('profiles').delete().eq('id', fixture.profileId);
    await admin.auth.admin.deleteUser(fixture.authUserId);
  });

  it('resolves as a workforce member with one class', async () => {
    const user = await teacher.getSessionUser();

    expect(user?.roles).toEqual(['workforce']);
    expect(user?.assignment?.classId).toBe(fixture.ownClassId);
  });

  it('reads its own roster', async () => {
    const roster = await teacher.getRoster(fixture.ownSessionId);

    expect(roster.map((row) => row.student.id)).toContain(fixture.ownStudentId);
  });

  it('cannot read another class roster', async () => {
    const roster = await teacher.getRoster(fixture.otherSessionId);

    // RLS returns an empty result rather than an error, so absence is the assertion.
    expect(roster.map((row) => row.student.id)).not.toContain(fixture.otherStudentId);
    expect(roster).toHaveLength(0);
  });

  it('cannot read another class student directly', async () => {
    expect(await teacher.getStudent(fixture.otherStudentId)).toBeNull();
    expect(await teacher.getStudent(fixture.ownStudentId)).not.toBeNull();
  });

  it('marks its own register', async () => {
    // Open marking lifts the time rule only, so this proves the class scoping on any day of the week.
    await setOpenMarking(true);
    const entry = await teacher.saveRegisterEntry({
      classSessionId: fixture.ownSessionId,
      studentId: fixture.ownStudentId,
      attendance: 'present',
      participationScore: 10,
      classworkScore: 5,
    });

    expect(entry.studentId).toBe(fixture.ownStudentId);
  });

  it('cannot mark another class register, even with open marking on', async () => {
    await setOpenMarking(true);
    await expect(
      teacher.saveRegisterEntry({
        classSessionId: fixture.otherSessionId,
        studentId: fixture.otherStudentId,
        attendance: 'present',
        participationScore: 10,
        classworkScore: 5,
      }),
    ).rejects.toThrow();
  });

  it('cannot edit a Sunday whose window has closed', async () => {
    await setOpenMarking(false);
    if (fixture.closedSessionId === null) {
      // Early in a year there may be no Sunday old enough; the policy is proven by the others.
      expect(fixture.closedSessionId).toBeNull();
      return;
    }

    await expect(
      teacher.saveRegisterEntry({
        classSessionId: fixture.closedSessionId,
        studentId: fixture.ownStudentId,
        attendance: 'absent',
        participationScore: 0,
        classworkScore: 0,
      }),
    ).rejects.toThrow();
  });

  it('cannot mark a Sunday that has not come', async () => {
    await setOpenMarking(false);
    if (fixture.futureSessionId === null) {
      // Late in a year there may be no Sunday left ahead; the closed case proves the rule.
      expect(fixture.futureSessionId).toBeNull();
      return;
    }

    await expect(
      teacher.saveRegisterEntry({
        classSessionId: fixture.futureSessionId,
        studentId: fixture.ownStudentId,
        attendance: 'present',
        participationScore: 5,
        classworkScore: 5,
      }),
    ).rejects.toThrow();
  });

  it('cannot grant itself a pass', async () => {
    await expect(
      teacher.grantExtraPass(fixture.prepSessionId, fixture.profileId, fixture.profileId),
    ).rejects.toThrow();
  });

  it('cannot make itself a Super Admin', async () => {
    const { error } = await raw
      .from('profile_roles')
      .insert({ profile_id: fixture.profileId, role: 'super_admin' });

    expect(error).not.toBeNull();
  });

  it('cannot read or alter the audit log', async () => {
    // Only Super Admin may read it, so a teacher sees nothing to begin with.
    const read = await raw.from('audit_log').select('id').limit(5);
    expect(read.data ?? []).toHaveLength(0);

    const before = (await admin.from('audit_log').select('id', { count: 'exact', head: true })) as {
      count: number | null;
    };

    await raw.from('audit_log').delete().neq('id', 0);
    await raw.from('audit_log').update({ field_name: 'tampered' }).neq('id', 0);

    // There is no update or delete policy, so both match zero rows rather than erroring. What
    // matters is that nothing changed — checked with the service role, which can see everything.
    const after = (await admin.from('audit_log').select('id', { count: 'exact', head: true })) as {
      count: number | null;
    };
    expect(after.count).toBe(before.count);

    const tampered = (await admin
      .from('audit_log')
      .select('id')
      .eq('field_name', 'tampered')
      .limit(1)) as { data: Array<{ id: number }> | null };
    expect(tampered.data ?? []).toHaveLength(0);
  });

  it('cannot see another worker prep or Sunday records', async () => {
    const others = (await admin
      .from('profiles')
      .select('id')
      .neq('id', fixture.profileId)
      .limit(1)) as { data: Array<{ id: Uuid }> };

    const standing = await teacher.getPrepStanding(others.data[0]!.id, fixture.prepSessionId);

    // The profile is unreadable, so the standing falls back to nothing rather than leaking.
    expect(standing.used).toBe(0);
  });

  it('sees no other class offering figures', async () => {
    // Class names are reference data and deliberately readable — a worker needs them to know which
    // class they are in. The money is not: `class_sessions` is scoped, so every other class's
    // total comes back as zero rather than being hidden entirely.
    const year = (await teacher.getActiveSchoolYear())!;
    const own = await teacher.getClass(fixture.ownClassId);
    const summary = await teacher.listOfferingSummary(year.id);

    for (const row of summary) {
      if (row.className === own?.class.name) continue;
      expect(row.total, `${row.className} leaked an offering total`).toBe(0);
      expect(row.sundays, `${row.className} leaked Sunday counts`).toBe(0);
    }
  });

  it('cannot read the admin dashboard figures for other classes', async () => {
    const overview = await teacher.getAdminOverview(new Date().toISOString().slice(0, 10));

    // The overview loads, because a teacher may see their own class's state. What it must not do is
    // report another class as outstanding, which would disclose that class's register progress.
    for (const outstanding of overview?.outstandingClasses ?? []) {
      expect(outstanding.classId).toBe(fixture.ownClassId);
    }
  });
}, { timeout: TIMEOUT });
