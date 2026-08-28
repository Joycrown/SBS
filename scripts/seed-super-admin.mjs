#!/usr/bin/env node
/**
 * Creates the first Super Admin: an auth user plus the profile and role rows the policies read.
 *
 *   node scripts/seed-super-admin.mjs "Full Name" 08012345678 person@example.com [password]
 *
 * Idempotent — running it again updates the existing profile rather than failing. Uses the
 * service role because there is no signed-in user yet to satisfy RLS.
 *
 * Talks to the Auth and REST endpoints over fetch rather than through supabase-js: constructing
 * that client pulls in realtime, which needs a native WebSocket that Node 20 does not provide.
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

const [fullName, rawPhone, email, providedPassword] = process.argv.slice(2);

if (fullName === undefined || rawPhone === undefined || email === undefined) {
  console.error('Usage: node scripts/seed-super-admin.mjs "Full Name" <phone> <email> [password]');
  process.exit(1);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (url === undefined || serviceKey === undefined) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
  process.exit(1);
}

// Same normalisation the app uses, so the phone stored here is what sign-in will look up.
const phone = (() => {
  const digits = rawPhone.replace(/\D/g, '');
  return digits.startsWith('234') ? `0${digits.slice(3)}` : digits;
})();

if (!/^0[789][01]\d{8}$/.test(phone)) {
  console.error(`"${rawPhone}" is not an 11-digit Nigerian mobile number.`);
  process.exit(1);
}

const password = providedPassword ?? 'SbsAdmin2026';

const authHeaders = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function auth(path, init = {}) {
  const response = await fetch(`${url}/auth/v1${path}`, { ...init, headers: authHeaders });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body };
}

async function rest(path, init = {}) {
  const response = await fetch(`${url}/rest/v1${path}`, {
    ...init,
    headers: { ...authHeaders, Prefer: 'return=representation', ...(init.headers ?? {}) },
  });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, status: response.status, body };
}

function fail(label, detail) {
  console.error(`  ${label.padEnd(11)} ${detail}`);
  process.exit(1);
}

console.log(`Seeding ${fullName} <${email}> as Super Admin`);

// 1. Auth user. Confirmed immediately: there is no inbox to click through on staging.
let authUserId;

const created = await auth('/admin/users', {
  method: 'POST',
  body: JSON.stringify({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  }),
});

if (created.ok && created.body?.id !== undefined) {
  authUserId = created.body.id;
  console.log('  auth user   created');
} else {
  const existing = await auth(`/admin/users?page=1&per_page=200`);
  const users = Array.isArray(existing.body?.users) ? existing.body.users : [];
  const match = users.find((user) => user.email?.toLowerCase() === email.toLowerCase());

  if (match === undefined) {
    fail('auth user', created.body?.msg ?? created.body?.error_description ?? 'could not create');
  }

  authUserId = match.id;
  // Reset the password so the credentials printed below are known to work.
  const reset = await auth(`/admin/users/${authUserId}`, {
    method: 'PUT',
    body: JSON.stringify({ password, email_confirm: true }),
  });
  if (!reset.ok) fail('auth user', reset.body?.msg ?? 'could not reset password');

  console.log('  auth user   already existed, password reset');
}

// 2. Profile, keyed on phone because that is the login identifier.
const found = await rest(`/profiles?phone=eq.${encodeURIComponent(phone)}&select=id`);
if (!found.ok) fail('profile', found.body?.message ?? 'lookup failed');

let profileId;

if (Array.isArray(found.body) && found.body.length > 0) {
  profileId = found.body[0].id;
  const updated = await rest(`/profiles?id=eq.${profileId}`, {
    method: 'PATCH',
    body: JSON.stringify({
      auth_user_id: authUserId,
      full_name: fullName,
      email,
      is_active: true,
    }),
  });
  if (!updated.ok) fail('profile', updated.body?.message ?? 'update failed');
  console.log('  profile     updated');
} else {
  const inserted = await rest('/profiles', {
    method: 'POST',
    body: JSON.stringify({
      auth_user_id: authUserId,
      full_name: fullName,
      phone,
      email,
      is_active: true,
    }),
  });
  if (!inserted.ok) fail('profile', inserted.body?.message ?? 'insert failed');
  profileId = inserted.body[0].id;
  console.log('  profile     created');
}

// 3. Role. Super Admin only: administering the school is not teaching in it, so this account is
// never on the workforce roster, never assigned a class, and has no prep or attendance of its own.
// Someone who genuinely does both is given the workforce role deliberately, not by default.
const roles = await rest('/profile_roles', {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  body: JSON.stringify([{ profile_id: profileId, role: 'super_admin' }]),
});
if (!roles.ok) fail('roles', roles.body?.message ?? 'grant failed');
console.log('  roles       super_admin');

console.log('\nSign in with:');
console.log(`  phone     ${phone}`);
console.log(`  password  ${password}`);
