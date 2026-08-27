#!/usr/bin/env node
/**
 * Applies one migration file over a direct Postgres connection.
 *
 *   node scripts/apply-migration.mjs supabase/migrations/0006_example.sql
 *
 * Exists because `supabase db push` replays from the first migration when the remote history
 * table does not know about files applied by hand, and the early ones then fail on objects that
 * already exist. Runs inside a transaction, so a failure leaves nothing half-applied.
 */

import { readFileSync } from 'node:fs';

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

const file = process.argv[2];
if (file === undefined) {
  console.error('Usage: node scripts/apply-migration.mjs <path to .sql>');
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL ?? readEnvValue('.env.local', 'DATABASE_URL');
if (dbUrl === undefined) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const sql = readFileSync(file, 'utf8');
const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });

await client.connect();

try {
  await client.query('begin');
  await client.query(sql);
  await client.query('commit');
  console.log(`Applied ${file}`);
} catch (error) {
  await client.query('rollback');
  console.error(`Failed, rolled back: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
} finally {
  await client.end();
}
