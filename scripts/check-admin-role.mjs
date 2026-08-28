#!/usr/bin/env node
/**
 * Proves the `admin` role is exactly as wide as the Attendance screen needs, and no wider:
 *
 *   node scripts/check-admin-role.mjs
 *
 * Creates a throwaway worker, grants them `admin` with the service role, signs in as them, then
 * reads and writes through the *anon* key carrying their token — so what this measures is RLS, not
 * what the service role can see. Everything it creates is deleted at the end, pass or fail.
 *
 * The reads matter as much as the refusals. A missing read does not error: the query returns zero
 * rows, and the screen quietly shows every online worker as markable by hand, where a clerical mark
 * would overwrite a measured attendance.
 */

import { readFileSync } from 'node:fs';

function loadEnv(path) {
  const values = {};
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match === null) continue;
      const value = match[2].trim().replace(/^["']|["']$/g, '');
      if (value !== '') values[match[1]] = value;
    }
  } catch {
    // Fall through to process.env.
  }
  return values;
}

const env = { ...loadEnv('.env.local'), ...process.env };
const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (url === undefined || anonKey === undefined || serviceKey === undefined) {
  console.error('Supabase URL, anon key and service role key must all be set.');
  process.exit(1);
}

const PASSWORD = 'Attendance-admin-check-1';
const EMAIL = 'admin-role-check@example.invalid';

let failures = 0;
function report(label, ok, detail) {
  console.log(
    `  ${label.padEnd(30)} ${ok ? 'ok' : 'FAIL'}${detail === undefined ? '' : `  ${detail}`}`,
  );
  if (!ok) failures += 1;
}

async function rest(path, { method = 'GET', key, token, body, prefer } = {}) {
  const headers = { apikey: key, Authorization: `Bearer ${token ?? key}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (prefer !== undefined) headers.Prefer = prefer;

  const response = await fetch(`${url}/rest/v1${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, ok: response.ok, body: await response.json().catch(() => null) };
}

const service = (path, options) => rest(path, { ...options, key: serviceKey });

/** Rows created here, torn down in reverse order. */
const cleanup = [];

async function main() {
  // ---------------------------------------------------------------------------
  // A throwaway person holding `admin`.
  // ---------------------------------------------------------------------------

  const authResponse = await fetch(`${url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, email_confirm: true }),
  });
  const authUser = await authResponse.json().catch(() => null);
  const authUserId = authUser?.id;
  report('auth user created', typeof authUserId === 'string', authUser?.msg ?? authUser?.message);
  if (typeof authUserId !== 'string') return;
  cleanup.push(() =>
    fetch(`${url}/auth/v1/admin/users/${authUserId}`, {
      method: 'DELETE',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }),
  );

  const created = await service('/profiles', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      full_name: 'Attendance Admin Check',
      phone: '09099000111',
      email: EMAIL,
      auth_user_id: authUserId,
      is_active: true,
    },
  });
  const profileId = created.body?.[0]?.id;
  report('profile created', typeof profileId === 'string', created.body?.message);
  if (typeof profileId !== 'string') return;
  cleanup.push(() => service(`/profiles?id=eq.${profileId}`, { method: 'DELETE' }));

  const rolesCreated = await service('/profile_roles', {
    method: 'POST',
    body: [
      { profile_id: profileId, role: 'workforce' },
      { profile_id: profileId, role: 'admin' },
    ],
  });
  report('admin role granted', rolesCreated.ok, rolesCreated.body?.message);
  if (!rolesCreated.ok) return;

  const signIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  const session = await signIn.json().catch(() => null);
  const token = session?.access_token;
  report('signed in as admin', typeof token === 'string', session?.error_description);
  if (typeof token !== 'string') return;

  const as = (path, options) => rest(path, { ...options, key: anonKey, token });

  const isAdmin = await fetch(`${url}/rest/v1/rpc/is_attendance_admin`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  report('is_attendance_admin()', (await isAdmin.json().catch(() => null)) === true);

  const isSuper = await fetch(`${url}/rest/v1/rpc/is_super_admin`, {
    method: 'POST',
    headers: { apikey: anonKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  report('is_super_admin() false', (await isSuper.json().catch(() => null)) === false);

  // ---------------------------------------------------------------------------
  // Every read the Attendance screen makes. A count of zero is a failure, not an
  // absence: these tables all hold rows the service role can see.
  // ---------------------------------------------------------------------------

  console.log('\n  reads the marking screen needs');

  const yearId = (await service('/school_years?status=eq.active&select=id')).body?.[0]?.id;

  const reads = [
    ['workforce roster', '/profiles?select=id,full_name&limit=5'],
    ['their roles', '/profile_roles?select=role&limit=5'],
    ['class assignments', `/class_assignments?school_year_id=eq.${yearId}&select=profile_id&limit=5`],
    ['classes, for row labels', '/classes?select=id,name&limit=5'],
    ['school year allowance', '/school_years?select=id,free_thursday_allowance&limit=2'],
    ['prep sessions', `/prep_sessions?school_year_id=eq.${yearId}&select=id,session_date&limit=5`],
    ['who is online (passes)', '/pass_requests?select=profile_id,prep_session_id&limit=5'],
    ['sundays held', '/class_sessions?select=session_date&limit=5'],
  ];

  for (const [label, path] of reads) {
    const result = await as(path);
    const count = Array.isArray(result.body) ? result.body.length : -1;
    report(label, count > 0, `${count} rows`);
  }

  // ---------------------------------------------------------------------------
  // The two writes they are for.
  // ---------------------------------------------------------------------------

  console.log('\n  writes the role grants');

  const prepSessionId = (
    await service(`/prep_sessions?school_year_id=eq.${yearId}&select=id&limit=1`)
  ).body?.[0]?.id;

  if (typeof prepSessionId === 'string') {
    const marked = await as('/prep_attendance', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: {
        prep_session_id: prepSessionId,
        profile_id: profileId,
        status: 'present',
        source: 'manual',
      },
    });
    report('marks prep attendance', marked.ok, `status ${marked.status} ${marked.body?.message ?? ''}`);
    cleanup.push(() =>
      service(`/prep_attendance?prep_session_id=eq.${prepSessionId}&profile_id=eq.${profileId}`, {
        method: 'DELETE',
      }),
    );
  }

  const sunday = await as('/sunday_attendance', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: {
      school_year_id: yearId,
      profile_id: profileId,
      session_date: '2026-01-04',
      status: 'present',
    },
  });
  report('marks sunday attendance', sunday.ok, `status ${sunday.status} ${sunday.body?.message ?? ''}`);
  cleanup.push(() =>
    service(`/sunday_attendance?profile_id=eq.${profileId}&session_date=eq.2026-01-04`, {
      method: 'DELETE',
    }),
  );

  // ---------------------------------------------------------------------------
  // Everything else must be refused. A 403 or an empty read both count — RLS
  // returns nothing rather than erroring on a SELECT.
  // ---------------------------------------------------------------------------

  console.log('\n  refusals');

  const selfPromotion = await as('/profile_roles', {
    method: 'POST',
    body: { profile_id: profileId, role: 'super_admin' },
  });
  report('cannot self-promote', !selfPromotion.ok, `status ${selfPromotion.status}`);
  if (selfPromotion.ok) {
    cleanup.push(() =>
      service(`/profile_roles?profile_id=eq.${profileId}&role=eq.super_admin`, { method: 'DELETE' }),
    );
  }

  // A row valid enough to insert, so a refusal here is the policy's and not the schema's.
  const student = await as('/students', {
    method: 'POST',
    body: { student_code: 'CHK-0001', full_name: 'Should Not Exist', gender: 'male' },
  });
  report('cannot add a student', student.status === 403, `status ${student.status}`);
  if (student.ok) {
    cleanup.push(() => service('/students?student_code=eq.CHK-0001', { method: 'DELETE' }));
  }

  // Read the label back rather than trusting the status. RLS hides the row from the UPDATE, so it
  // matches nothing, and PostgREST answers a zero-row PATCH with 204 — indistinguishable from a
  // successful write by status alone. What was actually refused is what the value still says.
  const labelBefore = (await service(`/school_years?id=eq.${yearId}&select=label`)).body?.[0]?.label;
  await as(`/school_years?id=eq.${yearId}`, { method: 'PATCH', body: { label: 'Tampered' } });
  const labelAfter = (await service(`/school_years?id=eq.${yearId}&select=label`)).body?.[0]?.label;
  report('cannot edit the year', labelAfter === labelBefore, `label still ${labelAfter}`);

  const passGrant = await as('/pass_requests', {
    method: 'POST',
    body: { profile_id: profileId, prep_session_id: prepSessionId, consumed_allowance: false },
  });
  report('cannot grant a pass', !passGrant.ok, `status ${passGrant.status}`);

  const studentsRead = await as('/students?select=id&limit=5');
  report(
    'reads no students',
    Array.isArray(studentsRead.body) && studentsRead.body.length === 0,
    `${studentsRead.body?.length ?? 0} rows`,
  );

  const auditRead = await as('/audit_log?select=id&limit=5');
  report(
    'reads no audit log',
    Array.isArray(auditRead.body) && auditRead.body.length === 0,
    `${auditRead.body?.length ?? 0} rows`,
  );

  const attendanceRead = await as('/register_entries?select=id&limit=5');
  report(
    'reads no student register',
    Array.isArray(attendanceRead.body) && attendanceRead.body.length === 0,
    `${attendanceRead.body?.length ?? 0} rows`,
  );
}

console.log('The admin role boundary\n');

try {
  await main();
} finally {
  for (const undo of cleanup.reverse()) {
    await undo().catch(() => undefined);
  }
}

console.log(
  failures === 0
    ? '\nThe admin role reads what the screen needs and nothing more.'
    : `\n${failures} check(s) failed.`,
);
process.exit(failures === 0 ? 0 : 1);
