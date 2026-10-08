#!/usr/bin/env node
/**
 * Confirms a Supabase project is reachable and the schema is applied.
 *
 *   npm run db:check
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY from the environment. Exits
 * non-zero if the project is unreachable or a table is missing, so it can gate a deployment.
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
      process.env[key] = raw.trim().replace(/^["']|["']$/g, '');
    }
  } catch {
    // No file is fine; the variables may come from the shell.
  }
}

loadEnvFile('.env.local');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url === undefined || anonKey === undefined) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set.');
  process.exit(1);
}

const EXPECTED_TABLES = [
  'categories',
  'school_years',
  'quarters',
  'classes',
  'class_assignments',
  'profiles',
  'profile_roles',
  'invitations',
  'students',
  'enrollments',
  'class_sessions',
  'register_entries',
  'visitors',
  'visitor_attendance',
  'prep_sessions',
  'prep_attendance',
  'prep_access_tokens',
  'pass_requests',
  'sunday_attendance',
  'live_attendance_pulse',
  'marking_policy',
  'audit_log',
];

const headers = { apikey: anonKey, Authorization: `Bearer ${anonKey}` };

console.log(`Checking ${url}`);

const auth = await fetch(`${url}/auth/v1/health`, { headers }).catch(() => null);
console.log(`  auth        ${auth?.ok === true ? 'ok' : 'unreachable'}`);

const missing = [];
const denied = [];

for (const table of EXPECTED_TABLES) {
  const response = await fetch(`${url}/rest/v1/${table}?select=*&limit=0`, { headers }).catch(
    () => null,
  );

  if (response === null) {
    missing.push(`${table} (network error)`);
    continue;
  }

  if (response.status === 404) {
    missing.push(table);
    continue;
  }

  // 401 or an empty result both mean the table exists; RLS is doing its job for an anonymous key.
  if (response.status === 401 || response.status === 403) denied.push(table);
}

console.log(
  `  tables      ${EXPECTED_TABLES.length - missing.length}/${EXPECTED_TABLES.length} present`,
);
if (denied.length > 0) {
  console.log(`  RLS         ${denied.length} tables refuse an anonymous read, which is correct`);
}

if (missing.length > 0) {
  console.error(`\nMissing tables: ${missing.join(', ')}`);
  console.error('Apply supabase/migrations/*.sql in order, then run this again.');
  process.exit(1);
}

console.log('\nSchema is applied.');
