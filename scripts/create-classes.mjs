#!/usr/bin/env node
/**
 * Creates classes in one category of the active school year, each with its Sundays — what Classes
 * → Add class does, for many at once.
 *
 *   node scripts/create-classes.mjs --category=youths --capacity=15 "Youth A" "Youth B"
 *   node --env-file=.env.prod scripts/create-classes.mjs --prod --category=teenagers "Senior A"
 *   ... --dry-run    shows what would be created, then rolls it back
 *
 * Without --prod it uses DATABASE_URL (staging, in .env.local); with --prod, PROD_DATABASE_URL.
 *
 * One transaction for the lot, so a failure part-way leaves nothing half made. A class that already
 * exists in the category is skipped rather than refused, so the command can be run again safely.
 *
 * The Sundays are generated the way `generateSessionsFor` in src/lib/data/supabase/admin.ts does:
 * for every quarter, its first Sunday on or after the quarter's start, one per lesson plus the
 * revision Sunday. A class without them has an empty register for the whole year.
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

const args = process.argv.slice(2);
const isProd = args.includes('--prod');
const isDryRun = args.includes('--dry-run');
const option = (name) => args.find((arg) => arg.startsWith(`--${name}=`))?.split('=')[1];
const categoryCode = option('category');
const capacity = Number(option('capacity') ?? '15');
const names = args.filter((arg) => !arg.startsWith('--')).map((name) => name.trim()).filter(Boolean);

if (categoryCode === undefined || names.length === 0) {
  console.error(
    'Usage: node scripts/create-classes.mjs [--prod] [--dry-run] --category=<adults|youths|teenagers|children> [--capacity=15] "Class A" "Class B" ...',
  );
  process.exit(1);
}
if (!Number.isInteger(capacity) || capacity <= 0) {
  console.error('Capacity has to be a whole number above zero.');
  process.exit(1);
}

const urlVar = isProd ? 'PROD_DATABASE_URL' : 'DATABASE_URL';
const dbUrl = process.env[urlVar] ?? readEnvValue('.env.local', urlVar);
if (dbUrl === undefined) {
  console.error(`${urlVar} is not set.`);
  process.exit(1);
}

// The host only, never the password, so the operator can confirm the target.
const host = /@([^:/]+)/.exec(dbUrl)?.[1] ?? '(unknown host)';
console.log(`Target: ${host}${isProd ? '  (PRODUCTION)' : ''}${isDryRun ? '  — dry run' : ''}`);

/** `YYYY-MM-DD` plus days, in UTC, as the app's calendar does it. */
function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** One per lesson plus the revision Sunday, from the first Sunday on or after the start. */
function quarterSundays(startsOn, lessonCount) {
  const day = new Date(`${startsOn}T00:00:00Z`).getUTCDay();
  const first = day === 0 ? startsOn : addDays(startsOn, 7 - day);
  return Array.from({ length: lessonCount + 1 }, (_, index) => addDays(first, index * 7));
}

const { default: pg } = await import('pg');
const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  await client.query('begin');

  const year = (
    await client.query(`select id, label from school_years where status = 'active'`)
  ).rows[0];
  if (year === undefined) throw new Error('There is no active school year. Set one up first.');

  const category = (
    await client.query(`select id, name from categories where code = $1`, [categoryCode])
  ).rows[0];
  if (category === undefined) throw new Error(`There is no category "${categoryCode}".`);

  // Dates as text: a Postgres date read as a JS Date is UTC midnight and can shift a day locally.
  const quarters = (
    await client.query(
      `select id, starts_on::text as starts_on, lesson_count from quarters
       where school_year_id = $1 order by ordinal`,
      [year.id],
    )
  ).rows;
  if (quarters.length === 0) throw new Error(`${year.label} has no quarters.`);

  const existing = new Set(
    (
      await client.query(
        `select lower(name) as name from classes where school_year_id = $1 and category_id = $2`,
        [year.id, category.id],
      )
    ).rows.map((row) => row.name),
  );

  console.log(`${year.label} · ${category.name} · capacity ${capacity}\n`);

  let created = 0;
  for (const name of names) {
    if (existing.has(name.toLowerCase())) {
      console.log(`  ${name.padEnd(16)} already exists — skipped`);
      continue;
    }

    const classId = (
      await client.query(
        `insert into classes (school_year_id, category_id, name, capacity)
         values ($1, $2, $3, $4) returning id`,
        [year.id, category.id, name, capacity],
      )
    ).rows[0].id;

    const sessions = quarters.flatMap((quarter) =>
      quarterSundays(quarter.starts_on, quarter.lesson_count).map((sunday, index) => [
        classId,
        quarter.id,
        sunday,
        index + 1,
      ]),
    );

    // One insert per class: unnest keeps it to a single round trip for every Sunday of the year.
    await client.query(
      `insert into class_sessions (class_id, quarter_id, session_date, week_ordinal)
       select * from unnest($1::uuid[], $2::uuid[], $3::date[], $4::int[])`,
      [
        sessions.map((row) => row[0]),
        sessions.map((row) => row[1]),
        sessions.map((row) => row[2]),
        sessions.map((row) => row[3]),
      ],
    );

    existing.add(name.toLowerCase());
    created += 1;
    console.log(`  ${name.padEnd(16)} created, ${sessions.length} Sundays`);
  }

  if (isDryRun) {
    await client.query('rollback');
    console.log(`\nDry run: ${created} would be created. Nothing was saved.`);
  } else {
    await client.query('commit');
    console.log(`\n${created} created.`);
  }
} catch (error) {
  await client.query('rollback').catch(() => {});
  console.error(`\nNothing was created: ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
