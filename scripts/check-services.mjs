#!/usr/bin/env node
/**
 * Verifies every external service end to end.
 *
 *   npm run check:services
 *
 * Reads .env.local. Reports what works, what is missing, and what is misconfigured, then exits
 * non-zero if anything essential is broken so it can gate a deployment.
 */

import { readFileSync } from 'node:fs';

function loadEnvFile(path) {
  try {
    // Split on either line ending: a Windows-authored file leaves \r on every value.
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match === null) continue;

      const [, key, raw] = match;
      if (process.env[key] !== undefined) continue;

      // Tolerate spaces around the separator and surrounding quotes. A declared-but-empty value
      // is left unset, so the checks below report it as missing rather than configured.
      const value = raw.trim().replace(/^["']|["']$/g, '');
      if (value !== '') process.env[key] = value;
    }
  } catch {
    // Absent file is fine; variables may come from the shell.
  }
}

loadEnvFile('.env.local');

const problems = [];
const warnings = [];

function report(label, ok, detail) {
  const mark = ok === true ? 'ok  ' : ok === null ? 'skip' : 'FAIL';
  console.log(`  ${mark}  ${label.padEnd(28)} ${detail}`);
}

// ---------------------------------------------------------------------------
console.log('\nSupabase');
// ---------------------------------------------------------------------------

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (supabaseUrl === undefined || anonKey === undefined) {
  report('credentials', false, 'NEXT_PUBLIC_SUPABASE_URL or ANON_KEY missing');
  problems.push('Supabase credentials');
} else {
  const health = await fetch(`${supabaseUrl}/auth/v1/health`, {
    headers: { apikey: anonKey },
  }).catch(() => null);
  const authOk = health?.ok === true;
  report('auth service', authOk, authOk ? 'reachable' : 'unreachable');
  if (!authOk) problems.push('Supabase auth');

  // A seeded, policy-protected table proves both that the schema is applied and that RLS is on.
  const anonRead = await fetch(`${supabaseUrl}/rest/v1/categories?select=code`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  }).catch(() => null);

  if (anonRead === null) {
    report('schema', false, 'could not query categories');
    problems.push('Supabase schema');
  } else if (anonRead.status === 404) {
    report('schema', false, 'categories table missing — apply migrations');
    problems.push('Supabase schema');
  } else {
    const rows = await anonRead.json().catch(() => null);
    const count = Array.isArray(rows) ? rows.length : -1;
    report('schema', true, 'tables present');
    report(
      'RLS on categories',
      count === 0,
      count === 0 ? 'anon read blocked' : `anon read returned ${count} rows`,
    );
    if (count !== 0) problems.push('RLS is not blocking anonymous reads');
  }

  if (serviceKey === undefined) {
    report('service role', null, 'SUPABASE_SERVICE_ROLE_KEY not set');
    warnings.push('Service role key missing: sign-in by phone will not work');
  } else {
    const seeded = await fetch(`${supabaseUrl}/rest/v1/categories?select=code`, {
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
    }).catch(() => null);
    const rows = seeded === null ? null : await seeded.json().catch(() => null);
    const ok = Array.isArray(rows) && rows.length === 4;
    report('service role', ok, ok ? '4 categories seeded' : 'unexpected response');
    if (!ok) problems.push('Service role key or seed data');
  }

  const presence = await fetch(`${supabaseUrl}/rest/v1/prep_presence_events?select=id&limit=0`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  }).catch(() => null);
  const presenceOk = presence !== null && presence.status !== 404;
  report('presence events', presenceOk, presenceOk ? 'table present' : 'apply migration 0005');
  if (!presenceOk) warnings.push('Migration 0005 not applied: the LiveKit webhook cannot persist');
}

if (process.env.DATABASE_URL === undefined) {
  report('DATABASE_URL', null, 'not set — npm run db:types will fail');
  warnings.push('DATABASE_URL missing: type generation unavailable');
} else {
  report('DATABASE_URL', true, 'set');
}

// ---------------------------------------------------------------------------
console.log('\nLiveKit');
// ---------------------------------------------------------------------------

const liveKitUrl = process.env.NEXT_PUBLIC_LIVEKIT_URL;
const liveKitKey = process.env.LIVEKIT_API_KEY;
const liveKitSecret = process.env.LIVEKIT_API_SECRET;

if (process.env.LIVEKIT_URL !== undefined && liveKitUrl === undefined) {
  report('url variable', false, 'found LIVEKIT_URL; the browser needs NEXT_PUBLIC_LIVEKIT_URL');
  problems.push('Rename LIVEKIT_URL to NEXT_PUBLIC_LIVEKIT_URL');
} else {
  report('url variable', liveKitUrl !== undefined, liveKitUrl ?? 'missing');
  if (liveKitUrl === undefined) problems.push('NEXT_PUBLIC_LIVEKIT_URL');
}

if (liveKitKey === undefined || liveKitSecret === undefined) {
  report('credentials', false, 'API key or secret missing');
  problems.push('LiveKit credentials');
} else {
  // Minting a token locally proves the credentials are well formed without joining a room.
  try {
    const { AccessToken } = await import('livekit-server-sdk');
    const token = new AccessToken(liveKitKey, liveKitSecret, { identity: 'check', ttl: 60 });
    token.addGrant({ room: 'sbs-prep-check', roomJoin: true });
    const jwt = await token.toJwt();
    const ok = typeof jwt === 'string' && jwt.split('.').length === 3;
    report('token minting', ok, ok ? 'signed a join token' : 'unexpected token shape');
    if (!ok) problems.push('LiveKit token minting');
  } catch (error) {
    report('token minting', false, error instanceof Error ? error.message : 'failed');
    problems.push('LiveKit token minting');
  }
}

if (liveKitUrl !== undefined) {
  // The signalling host answers over HTTPS even though clients connect over wss.
  const host = liveKitUrl.replace(/^wss:/, 'https:');
  const reachable = await fetch(host, { method: 'GET' }).catch(() => null);
  const ok = reachable !== null;
  report('host reachable', ok, ok ? `responded ${reachable.status}` : 'unreachable');
  if (!ok) problems.push('LiveKit host unreachable');
}

// Webhooks are signed with the same API key and secret, so there is no extra credential to check.
// What cannot be verified from here is whether the dashboard webhook actually points at us.
report(
  'webhook signing',
  liveKitKey !== undefined && liveKitSecret !== undefined,
  'uses the API key and secret',
);

// ---------------------------------------------------------------------------
console.log('\nResend');
// ---------------------------------------------------------------------------

const resendKey = process.env.RESEND_API_KEY;
const emailFrom = process.env.EMAIL_FROM;

if (resendKey === undefined) {
  report('credentials', false, 'RESEND_API_KEY missing');
  problems.push('Resend credentials');
} else {
  const domains = await fetch('https://api.resend.com/domains', {
    headers: { Authorization: `Bearer ${resendKey}` },
  }).catch(() => null);

  if (domains === null) {
    report('api key', false, 'could not reach Resend');
    problems.push('Resend unreachable');
  } else if (domains.status === 401) {
    report('api key', false, 'rejected');
    problems.push('Resend API key rejected');
  } else {
    report('api key', true, 'accepted');

    const body = await domains.json().catch(() => null);
    const list = Array.isArray(body?.data) ? body.data : [];
    const sendingDomain = emailFrom?.match(/@([^>\s]+)/)?.[1];
    const match = list.find((entry) => entry.name === sendingDomain);

    if (sendingDomain === undefined) {
      report('sending domain', false, 'EMAIL_FROM has no address');
      problems.push('EMAIL_FROM');
    } else if (match === undefined) {
      report('sending domain', false, `${sendingDomain} is not registered in Resend`);
      problems.push(`Verify ${sendingDomain} in Resend`);
    } else {
      const verified = match.status === 'verified';
      report('sending domain', verified, `${sendingDomain} is ${match.status}`);
      if (!verified) warnings.push(`${sendingDomain} is ${match.status}: mail may land in spam`);
    }
  }
}

// ---------------------------------------------------------------------------
console.log('');

if (warnings.length > 0) {
  console.log('Warnings:');
  for (const warning of warnings) console.log(`  - ${warning}`);
  console.log('');
}

if (problems.length > 0) {
  console.error('Problems:');
  for (const problem of problems) console.error(`  - ${problem}`);
  process.exit(1);
}

console.log('Every service is reachable and configured.');
