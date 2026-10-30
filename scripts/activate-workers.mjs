#!/usr/bin/env node
/**
 * Gives every workforce member without a sign-in one, with their starting password — what
 * /api/workforce/activate does after an import or "Add person", for the ones it could not reach.
 *
 *   node scripts/activate-workers.mjs --dry-run
 *   node --env-file=.env.prod scripts/activate-workers.mjs --prod
 *
 * The starting password is the surname, written again until it is at least six characters: Ale
 * becomes AleAle. This mirrors `surnamePassword` in src/lib/domain/credentials.ts — change both
 * together, or a worker is told one password and given another.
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

const MIN_PASSWORD_LENGTH = 6;

function surnamePassword(surname) {
  const trimmed = (surname ?? '').trim();
  if (trimmed === '' || !/[a-zA-Z]/.test(trimmed)) return null;
  return trimmed.repeat(Math.ceil(MIN_PASSWORD_LENGTH / trimmed.length));
}

const env = { ...loadEnv('.env.local'), ...process.env };
const args = process.argv.slice(2);
const isProd = args.includes('--prod');
const isDryRun = args.includes('--dry-run');

const urlVar = isProd ? 'PROD_SUPABASE_URL' : 'NEXT_PUBLIC_SUPABASE_URL';
const keyVar = isProd ? 'PROD_SUPABASE_SERVICE_ROLE_KEY' : 'SUPABASE_SERVICE_ROLE_KEY';
const url = env[urlVar];
const serviceKey = env[keyVar];
if (url === undefined || serviceKey === undefined) {
  console.error(`${urlVar} and ${keyVar} must be set.`);
  process.exit(1);
}

console.log(`Target: ${new URL(url).hostname}${isProd ? '  (PRODUCTION)' : ''}${isDryRun ? '  — dry run' : ''}`);

const headers = { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' };
async function call(path, init = {}) {
  const response = await fetch(`${url}${path}`, { ...init, headers: { ...headers, ...(init.headers ?? {}) } });
  const body = await response.json().catch(() => null);
  return { ok: response.ok, body };
}

// Workforce members only: a Super Admin is seeded with their own password and never activated here.
const found = await call(
  '/rest/v1/profiles?auth_user_id=is.null&is_active=eq.true&select=id,full_name,surname,email,profile_roles!inner(role)&profile_roles.role=eq.workforce&order=full_name',
);
if (!found.ok) {
  console.error(`Could not load the workforce: ${found.body?.message ?? 'unknown error'}`);
  process.exit(1);
}

const people = found.body ?? [];
console.log(`${people.length} without a sign-in\n`);

let activated = 0;
for (const person of people) {
  const password = surnamePassword(person.surname);
  if (password === null) {
    console.log(`  ${person.full_name.padEnd(28)} skipped — no surname recorded`);
    continue;
  }
  if (isDryRun) {
    console.log(`  ${person.full_name.padEnd(28)} would get ${password}`);
    continue;
  }

  const created = await call('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email: person.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: person.full_name },
    }),
  });
  if (!created.ok || created.body?.id === undefined) {
    console.log(`  ${person.full_name.padEnd(28)} FAILED — ${created.body?.msg ?? created.body?.message ?? 'could not be created'}`);
    continue;
  }

  const linked = await call(`/rest/v1/profiles?id=eq.${person.id}`, {
    method: 'PATCH',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify({ auth_user_id: created.body.id }),
  });
  if (!linked.ok) {
    // An auth user with no profile blocks a later attempt, so it is removed rather than left behind.
    await call(`/auth/v1/admin/users/${created.body.id}`, { method: 'DELETE' });
    console.log(`  ${person.full_name.padEnd(28)} FAILED — could not be linked, undone`);
    continue;
  }

  activated += 1;
  console.log(`  ${person.full_name.padEnd(28)} password ${password}`);
}

console.log(isDryRun ? '\nDry run: nothing was created.' : `\n${activated} given a sign-in.`);
