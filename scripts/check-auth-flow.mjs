#!/usr/bin/env node
/**
 * Proves the sign-in path end to end against the real database:
 *
 *   node scripts/check-auth-flow.mjs <phone> <password>
 *
 * Repeats what /api/auth/sign-in does — resolve phone to email with the service role, then sign in
 * — and then reads back through the *anon* key carrying the user's token, so what it verifies is
 * what RLS actually grants a signed-in Super Admin, not what the service role can see.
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

const [rawPhone, password] = process.argv.slice(2);
if (rawPhone === undefined || password === undefined) {
  console.error('Usage: node scripts/check-auth-flow.mjs <phone> <password>');
  process.exit(1);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (url === undefined || anonKey === undefined || serviceKey === undefined) {
  console.error('Supabase URL, anon key and service role key must all be set.');
  process.exit(1);
}

const phone = (() => {
  const digits = rawPhone.replace(/\D/g, '');
  return digits.startsWith('234') ? `0${digits.slice(3)}` : digits;
})();

let failures = 0;

function report(label, ok, detail) {
  console.log(`  ${label.padEnd(22)} ${ok ? 'ok' : 'FAIL'}${detail === undefined ? '' : `  ${detail}`}`);
  if (!ok) failures += 1;
}

async function get(path, key, token) {
  const response = await fetch(`${url}/rest/v1${path}`, {
    headers: { apikey: key, Authorization: `Bearer ${token ?? key}` },
  });
  return { ok: response.ok, body: await response.json().catch(() => null) };
}

async function rpc(name, key, token) {
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${token ?? key}`, 'Content-Type': 'application/json' },
    body: '{}',
  });
  return { ok: response.ok, body: await response.json().catch(() => null) };
}

console.log(`Sign-in flow for ${phone}\n`);

// 1. Phone to email, exactly as the route does it.
const lookup = await get(
  `/profiles?phone=eq.${encodeURIComponent(phone)}&select=email,is_active`,
  serviceKey,
);
const found = Array.isArray(lookup.body) ? lookup.body[0] : undefined;
report('phone resolves', found !== undefined, found?.email);
report('account active', found?.is_active === true);

if (found === undefined) process.exit(1);

// 2. Password grant.
const signIn = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anonKey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: found.email, password }),
});
const session = await signIn.json().catch(() => null);
const token = session?.access_token;
report('password accepted', typeof token === 'string', signIn.ok ? undefined : session?.error_description);

if (typeof token !== 'string') process.exit(1);

// 3. A wrong password must be refused, or the check above proves nothing.
const wrong = await fetch(`${url}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: anonKey, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: found.email, password: `${password}-wrong` }),
});
report('wrong password refused', wrong.status === 400 || wrong.status === 401, `status ${wrong.status}`);

// 4. Everything below uses the anon key plus the user's token: this is the RLS path.
const authUserId = session.user?.id;

const profile = await get(
  `/profiles?auth_user_id=eq.${authUserId}&select=id,full_name,phone,is_active`,
  anonKey,
  token,
);
const me = Array.isArray(profile.body) ? profile.body[0] : undefined;
report('profile via RLS', me !== undefined, me?.full_name);

if (me === undefined) process.exit(1);

const roles = await get(`/profile_roles?profile_id=eq.${me.id}&select=role`, anonKey, token);
const granted = Array.isArray(roles.body) ? roles.body.map((row) => row.role).sort() : [];
report('roles via RLS', granted.includes('super_admin'), granted.join(', '));

const isSuperAdmin = await rpc('is_super_admin', anonKey, token);
report('is_super_admin()', isSuperAdmin.body === true, String(isSuperAdmin.body));

const currentProfile = await rpc('current_profile_id', anonKey, token);
report('current_profile_id()', currentProfile.body === me.id, currentProfile.body === me.id ? undefined : String(currentProfile.body));

// 5. Super Admin reads across the school; a plain worker would not.
const categories = await get('/categories?select=id', anonKey, token);
report('reads categories', Array.isArray(categories.body) && categories.body.length > 0, `${categories.body?.length ?? 0} rows`);

// 6. Without a token the same query must return nothing, or RLS is not engaged.
const anonymous = await get('/categories?select=id', anonKey);
report('anon sees nothing', Array.isArray(anonymous.body) && anonymous.body.length === 0, `${anonymous.body?.length ?? 0} rows`);

console.log(failures === 0 ? '\nSign-in flow works end to end.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
