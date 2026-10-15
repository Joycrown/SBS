#!/usr/bin/env node
/**
 * Corrects the email address on an account, found by its phone number.
 *
 *   node scripts/change-email.mjs 08012345678 right@example.com
 *   node --env-file=.env.prod scripts/change-email.mjs --prod 08012345678 right@example.com
 *
 * For anyone the Workforce screen's "Change email" cannot reach — a Super Admin is not on the
 * workforce roster. Changes the sign-in and the profile together: sign-in looks the phone up, then
 * signs in with the profile's email, so the two disagreeing would lock the person out.
 *
 * Without --prod it targets NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (staging, in
 * .env.local). With --prod it reads PROD_SUPABASE_URL and PROD_SUPABASE_SERVICE_ROLE_KEY.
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

const args = process.argv.slice(2);
const isProd = args.includes('--prod');
const [rawPhone, rawEmail] = args.filter((arg) => !arg.startsWith('--'));

if (rawPhone === undefined || rawEmail === undefined) {
  console.error('Usage: node scripts/change-email.mjs [--prod] <phone> <new email>');
  process.exit(1);
}

const email = rawEmail.trim();
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error(`"${email}" is not a valid email address.`);
  process.exit(1);
}

const phone = (() => {
  const digits = rawPhone.replace(/\D/g, '');
  return digits.startsWith('234') ? `0${digits.slice(3)}` : digits;
})();

const urlVar = isProd ? 'PROD_SUPABASE_URL' : 'NEXT_PUBLIC_SUPABASE_URL';
const keyVar = isProd ? 'PROD_SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_SERVICE_ROLE_KEY';
const url = env[urlVar];
const serviceKey = env[keyVar];

if (url === undefined || serviceKey === undefined) {
  console.error(`${urlVar} and ${keyVar} must be set.`);
  process.exit(1);
}

console.log(`Target: ${new URL(url).hostname}${isProd ? '  (PRODUCTION)' : ''}`);

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function call(path, init = {}) {
  const response = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, body };
}

const found = await call(`/rest/v1/profiles?phone=eq.${encodeURIComponent(phone)}&select=id,full_name,email,auth_user_id`);
const profile = Array.isArray(found.body) ? found.body[0] : undefined;
if (!found.ok || profile === undefined) {
  console.error(`No account has the phone number ${phone}.`);
  process.exit(1);
}

// The sign-in's own address, which can disagree with the profile when one was edited by hand — in
// the table editor, say. Phone sign-in breaks until the two match, so both are compared.
const signIn =
  profile.auth_user_id === null
    ? null
    : await call(`/auth/v1/admin/users/${profile.auth_user_id}`);
const signInEmail = signIn?.body?.email ?? null;

if (profile.email === email && (signInEmail === null || signInEmail === email)) {
  console.log(`${profile.full_name} already uses ${email}, on the profile and the sign-in.`);
  process.exit(0);
}

if (profile.email === email && signInEmail !== null) {
  // Only the sign-in is behind: bring it into line and stop.
  console.log(`${profile.full_name}: sign-in ${signInEmail} -> ${email} (profile already updated)`);
  const moved = await call(`/auth/v1/admin/users/${profile.auth_user_id}`, {
    method: 'PUT',
    body: JSON.stringify({ email, email_confirm: true }),
  });
  if (!moved.ok) {
    console.error(`  sign-in     refused: ${moved.body?.msg ?? moved.body?.message ?? 'unknown error'}`);
    process.exit(1);
  }
  console.log('  sign-in     updated');
  console.log('\nThey sign in with the same phone number and password as before.');
  process.exit(0);
}

// An invitation or letter goes to this address, so two profiles cannot share it.
const everyone = await call('/rest/v1/profiles?select=id,email');
const taken = (everyone.body ?? []).find(
  (row) => row.id !== profile.id && row.email.toLowerCase() === email.toLowerCase(),
);
if (taken !== undefined) {
  console.error(`Another account already uses ${email}.`);
  process.exit(1);
}

console.log(`${profile.full_name}: ${profile.email} -> ${email}`);

// Sign-in first: it is the one that can refuse, and refusing before the profile changes leaves
// nothing to undo.
if (profile.auth_user_id !== null) {
  const moved = await call(`/auth/v1/admin/users/${profile.auth_user_id}`, {
    method: 'PUT',
    body: JSON.stringify({ email, email_confirm: true }),
  });
  if (!moved.ok) {
    console.error(`  sign-in     refused: ${moved.body?.msg ?? moved.body?.message ?? 'unknown error'}`);
    process.exit(1);
  }
  console.log('  sign-in     updated');
}

const saved = await call(`/rest/v1/profiles?id=eq.${profile.id}`, {
  method: 'PATCH',
  headers: { Prefer: 'return=minimal' },
  body: JSON.stringify({ email }),
});

if (!saved.ok) {
  // Put the sign-in back, or phone sign-in would look up the old address and fail.
  if (profile.auth_user_id !== null) {
    await call(`/auth/v1/admin/users/${profile.auth_user_id}`, {
      method: 'PUT',
      body: JSON.stringify({ email: profile.email, email_confirm: true }),
    });
  }
  console.error('  profile     could not be saved; the sign-in was put back.');
  process.exit(1);
}

console.log('  profile     updated');
console.log('\nThey sign in with the same phone number and password as before.');
