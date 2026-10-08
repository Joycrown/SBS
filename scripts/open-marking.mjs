#!/usr/bin/env node
/**
 * Switches open marking on or off for a database: whether the class workforce may mark any Sunday
 * at any time, rather than only on the day until 10:15am.
 *
 *   node scripts/open-marking.mjs on "testing the register on staging"
 *   node scripts/open-marking.mjs off
 *   node scripts/open-marking.mjs status
 *
 * The app has its own half — NEXT_PUBLIC_OPEN_MARKING — and the two must agree. The app decides
 * what the screens offer; this decides what RLS will accept. Switching only one gives a register
 * that unlocks and then refuses every save, or one that stays locked over a database that would
 * have taken the marks.
 *
 * `on` is refused against production. `off` and `status` are always allowed: reading the switch,
 * and closing it, are what you want available if it has ended up somewhere it should not be.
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

const command = process.argv[2];
if (command !== 'on' && command !== 'off' && command !== 'status') {
  console.error('Usage: node scripts/open-marking.mjs <on | off | status> [reason]');
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL ?? readEnvValue('.env.local', 'DATABASE_URL');
if (dbUrl === undefined) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const environment =
  process.env.NEXT_PUBLIC_ENVIRONMENT ?? readEnvValue('.env.local', 'NEXT_PUBLIC_ENVIRONMENT');

if (command === 'on' && environment === 'production') {
  console.error(
    'Refusing to open marking while NEXT_PUBLIC_ENVIRONMENT is production.\n' +
      'Production keeps the 10:15am rule. Run this against staging or a local database instead.',
  );
  process.exit(1);
}

const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  if (command === 'status') {
    const { rows } = await client.query(
      'select is_open, reason, set_at from marking_policy limit 1',
    );
    const row = rows[0];

    if (row === undefined || !row.is_open) {
      console.log('Open marking is OFF. Registers open on their Sunday and close at 10:15am.');
    } else {
      console.log('Open marking is ON. The class workforce may mark any Sunday at any time.');
      console.log(`Reason : ${row.reason}`);
      console.log(`Set at : ${row.set_at.toISOString()}`);
      console.log('\nNEXT_PUBLIC_OPEN_MARKING=true must be set in the app to match.');
    }
  } else if (command === 'off') {
    await client.query('delete from marking_policy');
    console.log('Open marking is OFF. Registers open on their Sunday and close at 10:15am.');
    console.log('Remove NEXT_PUBLIC_OPEN_MARKING from the app environment too, then redeploy.');
  } else {
    const reason = process.argv[3] ?? 'testing';
    await client.query('delete from marking_policy');
    await client.query('insert into marking_policy (is_open, reason) values (true, $1)', [reason]);

    console.log('Open marking is ON. The class workforce may mark any Sunday at any time.');
    console.log('Set NEXT_PUBLIC_OPEN_MARKING=true in the app environment to match.');
  }
} finally {
  await client.end();
}
