import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { SupabaseRepository } from './repository';
import type { Client } from '@/lib/supabase/typed';
import type { ClassWithContext } from '@/lib/data/repository';
import type { SchoolYear, Uuid } from '@/lib/data/types';

/**
 * The path a worker takes from being imported to signing in: import, invitation, claim, sign in.
 *
 *   SBS_INTEGRATION=1 SBS_TEST_PHONE=… SBS_TEST_PASSWORD=… SBS_APP_URL=http://localhost:3212 \
 *     npx vitest run onboarding
 *
 * Needs the app running, because claiming goes through its API route rather than the repository.
 * Creates a worker with a throwaway phone and removes it afterwards.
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
const appUrl = env.SBS_APP_URL ?? 'http://localhost:3000';
const enabled = env.SBS_INTEGRATION === '1';

const TIMEOUT = 40_000;

/**
 * A number no real worker holds, so a failed run cannot collide with a person's record. The 0709
 * prefix is valid for `isValidPhone` but is not in use for mobile service.
 */
const TEST_PHONE = `0709${String(Date.now()).slice(-7)}`;
const TEST_PASSWORD = 'ClaimTest2026x';

describe.skipIf(!enabled)('Worker onboarding', () => {
  let repository: SupabaseRepository;
  let admin: ReturnType<typeof createClient>;
  let year: SchoolYear;
  let cls: ClassWithContext;
  let profileId: Uuid | null = null;
  let authUserId: string | null = null;

  beforeAll(async () => {
    const url = env.NEXT_PUBLIC_SUPABASE_URL!;
    const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY!;

    // Service-role client for the assertions a signed-in user is not allowed to make, and for
    // cleaning up afterwards.
    admin = createClient(url, serviceKey, {
      auth: { persistSession: false },
      realtime: { transport: (() => undefined) as never },
    });

    const lookup = (await fetch(
      `${url}/rest/v1/profiles?phone=eq.${(env.SBS_TEST_PHONE ?? '').replace(/\D/g, '')}&select=email`,
      { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
    ).then((response) => response.json())) as Array<{ email: string }>;

    const grant = (await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: lookup[0]!.email, password: env.SBS_TEST_PASSWORD }),
    }).then((response) => response.json())) as { access_token?: string };

    const client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${grant.access_token!}` } },
      realtime: { transport: (() => undefined) as never },
    }) as unknown as Client;

    repository = new SupabaseRepository(client);

    const active = await repository.getActiveSchoolYear();
    if (active === null) throw new Error('No active school year');
    year = active;

    const classes = await repository.listClasses(year.id);
    if (classes[0] === undefined) throw new Error('No classes');
    cls = classes[0];
  });

  afterAll(async () => {
    // Leaving a test worker behind would show up on the real workforce roster.
    if (authUserId !== null) await admin.auth.admin.deleteUser(authUserId);
    if (profileId !== null) await admin.from('profiles').delete().eq('id', profileId);
  });

  it('imports a worker and queues an invitation', async () => {
    const outcome = await repository.importWorkers([
      {
        fullName: 'Claim Test Worker',
        phone: TEST_PHONE,
        email: `claim.test.${Date.now()}@example.invalid`,
        gender: 'male',
      },
    ]);

    expect(outcome.duplicatePhones).toHaveLength(0);
    expect(outcome.created).toHaveLength(1);
    profileId = outcome.created[0]!.id;

    // Imported workers cannot sign in yet: there is no auth user until they claim.
    expect(outcome.created[0]!.authUserId).toBeNull();

    const invitations = await repository.listInvitations();
    const mine = invitations.find((row) => row.profile.id === profileId);
    expect(mine?.invitation.status).toBe('pending');
  });

  it('refuses the whole file when a phone is already in use', async () => {
    const outcome = await repository.importWorkers([
      {
        fullName: 'Duplicate Worker',
        phone: TEST_PHONE,
        email: `duplicate.${Date.now()}@example.invalid`,
      },
      {
        fullName: 'Innocent Worker',
        phone: `0709${String(Date.now() + 1).slice(-7)}`,
        email: `innocent.${Date.now()}@example.invalid`,
      },
    ]);

    // All-or-nothing: the second row is not created even though its own phone is free.
    expect(outcome.duplicatePhones).toContain(TEST_PHONE);
    expect(outcome.created).toHaveLength(0);
  });

  it('assigns the worker to a class', async () => {
    const assignment = await repository.assignToClass(profileId!, cls.class.id, 'teacher');

    expect(assignment.classId).toBe(cls.class.id);
    expect(assignment.schoolYearId).toBe(year.id);

    // One class per person per year, so a second assignment must be refused.
    await expect(repository.assignToClass(profileId!, cls.class.id, 'secretary')).rejects.toThrow();
  });

  it('shows the invited worker their own record when the phone matches', async () => {
    const response = await fetch(`${appUrl}/api/auth/claim?phone=${TEST_PHONE}`);
    const body = (await response.json()) as {
      fullName?: string;
      className?: string | null;
      position?: string | null;
    };

    expect(response.status).toBe(200);
    expect(body.fullName).toBe('Claim Test Worker');
    expect(body.className).toBe(cls.class.name);
    expect(body.position).toBe('teacher');
  });

  it('reveals nothing for a phone with no invitation', async () => {
    const response = await fetch(`${appUrl}/api/auth/claim?phone=07090000001`);

    expect(response.status).toBe(404);
    const body = (await response.json()) as { fullName?: string };
    expect(body.fullName).toBeUndefined();
  });

  it('refuses a password that does not meet the rules', async () => {
    const response = await fetch(`${appUrl}/api/auth/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: TEST_PHONE, password: 'short' }),
    });

    expect(response.status).toBe(400);
  });

  it('creates the account, then signs in with phone and password', async () => {
    const claimed = await fetch(`${appUrl}/api/auth/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: TEST_PHONE, password: TEST_PASSWORD }),
    });

    expect(claimed.status).toBe(200);

    const linked = (await admin
      .from('profiles')
      .select('auth_user_id')
      .eq('id', profileId!)
      .single()) as { data: { auth_user_id: string | null } | null };

    authUserId = linked.data?.auth_user_id ?? null;
    expect(authUserId).not.toBeNull();

    const signedIn = await fetch(`${appUrl}/api/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: TEST_PHONE, password: TEST_PASSWORD }),
    });

    const body = (await signedIn.json()) as { redirectTo?: string };
    expect(signedIn.status).toBe(200);
    // A worker with a class lands on their class, not the admin dashboard.
    expect(body.redirectTo).toBe('/class');
  });

  it('cannot be claimed twice', async () => {
    const again = await fetch(`${appUrl}/api/auth/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: TEST_PHONE, password: 'AnotherPass2026x' }),
    });

    expect(again.status).toBe(404);

    // The original password still works, so a second attempt cannot lock the worker out.
    const signedIn = await fetch(`${appUrl}/api/auth/sign-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone: TEST_PHONE, password: TEST_PASSWORD }),
    });
    expect(signedIn.status).toBe(200);
  });

  it('marks the invitation claimed', async () => {
    const invitations = await repository.listInvitations();
    const mine = invitations.find((row) => row.profile.id === profileId);

    expect(mine?.invitation.status).toBe('claimed');
    expect(mine?.invitation.claimedAt).not.toBeNull();

    // Resending a claimed invitation would issue a second route to an existing account.
    await expect(repository.resendInvitation(mine!.invitation.id)).rejects.toThrow();
  });
}, { timeout: TIMEOUT });
