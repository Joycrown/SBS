#!/usr/bin/env node
/**
 * Applies every migration, in filename order, to one database.
 *
 *   node scripts/apply-all-migrations.mjs                  # dry run against PROD_DATABASE_URL
 *   node scripts/apply-all-migrations.mjs --apply          # actually run them
 *   node scripts/apply-all-migrations.mjs --apply --url-var=DATABASE_URL
 *
 * For standing up a new project. `apply-migration.mjs` takes one file; this takes all of them and
 * stops at the first failure, so a broken migration cannot be followed by ones that depend on it.
 *
 * Each file runs in its own transaction rather than one transaction for the lot: `alter type ... add
 * value` cannot run in the same transaction that later uses the new value, which is why 0010 and
 * 0011 are separate files at all. One transaction around everything would reintroduce that problem.
 *
 * Refuses to run against a database that already has tables unless `--force` is given. Re-running
 * these on a populated database is mostly harmless — they are written with `if not exists` and
 * `drop policy if exists` — but "mostly" is not a guarantee worth making silently about live data.
 */

import { readFileSync, readdirSync } from 'node:fs';

function readEnvValue(path, name) {
  try {
    for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
      const match = /^\s*([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(line);
      if (match === null || match[1] !== name) continue;

      const value = match[2].trim().replace(/^["']|["']$/g, '');
      return value === '' ? undefined : value;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const args = process.argv.slice(2);
const shouldApply = args.includes('--apply');
const force = args.includes('--force');
const urlVar = args.find((a) => a.startsWith('--url-var='))?.split('=')[1] ?? 'PROD_DATABASE_URL';

const dbUrl = process.env[urlVar] ?? readEnvValue('.env.local', urlVar);
if (dbUrl === undefined) {
  console.error(`${urlVar} is not set. Add it to .env.local as a full postgresql:// URL.`);
  process.exit(1);
}

// The host, never the password: this is printed so the operator can confirm the target, and a
// connection string carries the credential.
const host = /@([^:/]+)/.exec(dbUrl)?.[1] ?? '(unknown host)';

const files = readdirSync('supabase/migrations')
  .filter((name) => name.endsWith('.sql'))
  .sort();

console.log(`${files.length} migrations -> ${host}`);
console.log(shouldApply ? '  MODE: applying\n' : '  MODE: dry run, nothing will be written\n');

const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const { rows } = await client.query(
    `select count(*)::int as n from information_schema.tables where table_schema = 'public'`,
  );
  const existing = rows[0].n;
  console.log(`  public schema currently holds ${existing} table(s)`);

  if (existing > 0 && shouldApply && !force) {
    console.error(
      '\nRefusing: that database already has tables. Re-run with --force if you are certain.',
    );
    process.exit(1);
  }

  if (!shouldApply) {
    for (const name of files) console.log(`    would apply ${name}`);
    console.log('\nDry run only. Add --apply to run them.');
    process.exit(0);
  }

  let applied = 0;
  for (const name of files) {
    const sql = readFileSync(`supabase/migrations/${name}`, 'utf8');

    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('commit');
      applied += 1;
      console.log(`  ok       ${name}`);
    } catch (error) {
      await client.query('rollback');
      console.error(`  FAILED   ${name}`);
      console.error(`           ${error instanceof Error ? error.message : String(error)}`);
      // Stopped rather than continued: a later migration almost certainly depends on this one, and
      // a half-migrated database is harder to reason about than one that stopped at a known file.
      console.error(`\nStopped after ${applied} of ${files.length}. Nothing from this file applied.`);
      process.exit(1);
    }
  }

  console.log(`\nApplied all ${applied} migrations.`);
} finally {
  await client.end();
}
