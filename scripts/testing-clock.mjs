#!/usr/bin/env node
/**
 * Sets or clears the database's pretend "today".
 *
 *   node scripts/testing-clock.mjs 2026-09-06 "testing the first Sunday"
 *   node scripts/testing-clock.mjs status
 *   node scripts/testing-clock.mjs clear
 *
 * The app has its own half of this — NEXT_PUBLIC_TODAY_OVERRIDE — and the two must be set to the
 * same date. The app's clock decides what the screens offer; this one decides what RLS will accept.
 * Setting only one gives you a form that unlocks and then refuses to save.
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

const argument = process.argv[2];
if (argument === undefined) {
  console.error('Usage: node scripts/testing-clock.mjs <YYYY-MM-DD | status | clear> [reason]');
  process.exit(1);
}

const dbUrl = process.env.DATABASE_URL ?? readEnvValue('.env.local', 'DATABASE_URL');
if (dbUrl === undefined) {
  console.error('DATABASE_URL is not set.');
  process.exit(1);
}

const environment =
  process.env.NEXT_PUBLIC_ENVIRONMENT ?? readEnvValue('.env.local', 'NEXT_PUBLIC_ENVIRONMENT');

/*
 * Refused against a production database, matching the app's own clock.
 *
 * `status` and `clear` stay allowed: reading the state, and undoing it, are what you want available
 * precisely when a pretend date has ended up somewhere it should not be.
 */
if (environment === 'production' && argument !== 'status' && argument !== 'clear') {
  console.error(
    'Refusing to set a pretend date while NEXT_PUBLIC_ENVIRONMENT is production.\n' +
      'Testing belongs on staging. Run this against a staging environment instead.',
  );
  process.exit(1);
}

const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  if (argument === 'status') {
    const { rows } = await client.query(
      /*
       * Cast to text in SQL, not converted in JS.
       *
       * A Postgres `date` arrives as a JS Date at UTC midnight, and `toISOString` then renders it in
       * UTC while `toString` renders it locally — west of UTC that reads back a day early. This
       * reported 2026-09-05 for a stored 2026-09-06, which is worse than no status at all: the whole
       * point of the command is to tell you what the database believes.
       */
      'select pretend_date::text as pretend_date, reason, set_at from testing_clock limit 1',
    );
    const real = (await client.query('select current_date::text as today')).rows[0].today;

    if (rows.length === 0) {
      console.log(`No pretend date set. The database is using the real date: ${real}.`);
    } else {
      const row = rows[0];
      console.log(`Pretend date : ${row.pretend_date}`);
      console.log(`Real date    : ${real}`);
      console.log(`Reason       : ${row.reason}`);
      console.log(`Set at       : ${row.set_at.toISOString()}`);
      console.log(
        `\nSet NEXT_PUBLIC_TODAY_OVERRIDE to the same date, or the screens and the database will disagree.`,
      );
    }
  } else if (argument === 'clear') {
    await client.query('delete from testing_clock');
    console.log('Pretend date cleared. Remove NEXT_PUBLIC_TODAY_OVERRIDE too, then redeploy.');
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(argument)) {
      console.error(`"${argument}" is not a date as YYYY-MM-DD.`);
      process.exit(1);
    }

    const reason = process.argv[3] ?? 'testing';
    await client.query('delete from testing_clock');
    await client.query(
      'insert into testing_clock (pretend_date, reason) values ($1, $2)',
      [argument, reason],
    );

    console.log(`The database now treats ${argument} as today.`);
    console.log(`Set NEXT_PUBLIC_TODAY_OVERRIDE=${argument} in the app environment to match.`);
  }
} finally {
  await client.end();
}
