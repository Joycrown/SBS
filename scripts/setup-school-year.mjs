#!/usr/bin/env node
/**
 * Opens a school year: the year itself, its four quarters, one class per category, and every
 * Sunday and Thursday in the calendar.
 *
 *   node scripts/setup-school-year.mjs 2026/2027 2026-09-06
 *
 * The second argument is the first Sunday of the year. Idempotent on the year label — running it
 * again reports what already exists rather than creating duplicates.
 *
 * Uses the service role because opening a year is an administrative act performed before anyone is
 * necessarily signed in, and talks to REST over fetch because supabase-js needs a WebSocket that
 * Node 20 does not provide.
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

const [label, firstSunday] = process.argv.slice(2);

if (label === undefined || firstSunday === undefined) {
  console.error('Usage: node scripts/setup-school-year.mjs <label> <first-sunday>');
  console.error('   eg: node scripts/setup-school-year.mjs 2026/2027 2026-09-06');
  process.exit(1);
}

if (!/^\d{4}-\d{2}-\d{2}$/.test(firstSunday)) {
  console.error(`"${firstSunday}" is not a YYYY-MM-DD date.`);
  process.exit(1);
}

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;

if (url === undefined || serviceKey === undefined) {
  console.error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set.');
  process.exit(1);
}

const MS_PER_DAY = 86_400_000;

function addDays(date, days) {
  return new Date(new Date(`${date}T00:00:00.000Z`).getTime() + days * MS_PER_DAY)
    .toISOString()
    .slice(0, 10);
}

function dayOfWeek(date) {
  return new Date(`${date}T00:00:00.000Z`).getUTCDay();
}

if (dayOfWeek(firstSunday) !== 0) {
  console.error(`${firstSunday} is not a Sunday.`);
  process.exit(1);
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
  Prefer: 'return=representation',
};

async function rest(path, init = {}) {
  const response = await fetch(`${url}/rest/v1${path}`, {
    ...init,
    headers: { ...headers, ...(init.headers ?? {}) },
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.message ?? `${response.status} on ${path}`);
  }
  return body;
}

console.log(`Opening ${label}, first Sunday ${firstSunday}\n`);

// Four quarters of 13 lessons, each with a closing revision Sunday, matching planSchoolYear in the
// domain layer. Kept as plain JS here because this script runs under node without a TS loader.
const LESSONS_PER_QUARTER = 13;
const WEEKS_PER_QUARTER = LESSONS_PER_QUARTER + 1;

const quarters = [1, 2, 3, 4].map((ordinal) => {
  const startsOn = addDays(firstSunday, (ordinal - 1) * WEEKS_PER_QUARTER * 7);
  return {
    ordinal,
    label: `Quarter ${ordinal}`,
    starts_on: startsOn,
    // Ends the Saturday before the next quarter begins, so the ranges never overlap.
    ends_on: addDays(startsOn, WEEKS_PER_QUARTER * 7 - 1),
    lesson_count: LESSONS_PER_QUARTER,
    sundays: Array.from({ length: WEEKS_PER_QUARTER }, (_, week) => addDays(startsOn, week * 7)),
  };
});

const yearStartsOn = firstSunday;
const yearEndsOn = quarters[3].ends_on;

// 1. The year. Only one may be active, enforced by a partial unique index.
const existingYears = await rest(`/school_years?label=eq.${encodeURIComponent(label)}&select=id`);
let yearId;

if (existingYears.length > 0) {
  yearId = existingYears[0].id;
  console.log('  year        already exists');
} else {
  const active = await rest('/school_years?status=eq.active&select=id,label');
  if (active.length > 0) {
    console.error(`  year        "${active[0].label}" is still active. Close it first.`);
    process.exit(1);
  }

  const created = await rest('/school_years', {
    method: 'POST',
    body: JSON.stringify({
      label,
      starts_on: yearStartsOn,
      ends_on: yearEndsOn,
      status: 'active',
      // DECISIONS.md: 5 online Thursdays a worker owns for the year, and 2 grants per
      // administrator each Thursday.
      free_thursday_allowance: 5,
      weekly_grant_allowance: 2,
    }),
  });
  yearId = created[0].id;
  console.log(`  year        created, ${yearStartsOn} to ${yearEndsOn}`);
}

// 2. Quarters.
const existingQuarters = await rest(
  `/quarters?school_year_id=eq.${yearId}&select=id,ordinal`,
);
const quarterIds = new Map(existingQuarters.map((row) => [row.ordinal, row.id]));

const missingQuarters = quarters.filter((quarter) => !quarterIds.has(quarter.ordinal));
if (missingQuarters.length > 0) {
  const created = await rest('/quarters', {
    method: 'POST',
    body: JSON.stringify(
      missingQuarters.map((quarter) => ({
        school_year_id: yearId,
        ordinal: quarter.ordinal,
        label: quarter.label,
        starts_on: quarter.starts_on,
        ends_on: quarter.ends_on,
        lesson_count: quarter.lesson_count,
      })),
    ),
  });
  for (const row of created) quarterIds.set(row.ordinal, row.id);
}
console.log(`  quarters    ${quarterIds.size} of 4`);

// 3. One class per category, named after it. More are added from the Classes screen.
const categories = await rest('/categories?select=id,code,name&order=display_order');
if (categories.length === 0) {
  console.error('  classes     no categories found; the schema seed did not run');
  process.exit(1);
}

const existingClasses = await rest(`/classes?school_year_id=eq.${yearId}&select=id,category_id`);
const classByCategory = new Map(existingClasses.map((row) => [row.category_id, row.id]));

const missingClasses = categories.filter((category) => !classByCategory.has(category.id));
if (missingClasses.length > 0) {
  const created = await rest('/classes', {
    method: 'POST',
    body: JSON.stringify(
      missingClasses.map((category) => ({
        school_year_id: yearId,
        category_id: category.id,
        name: `${category.name} A`,
        capacity: 30,
      })),
    ),
  });
  for (const row of created) classByCategory.set(row.category_id, row.id);
}
console.log(`  classes     ${classByCategory.size} (one per category)`);

// 4. Sunday calendar: every class gets a row for every Sunday of every quarter.
const classIds = [...classByCategory.values()];
const existingSessions = await rest(
  `/class_sessions?class_id=in.(${classIds.join(',')})&select=class_id,session_date`,
);
const seen = new Set(existingSessions.map((row) => `${row.class_id}|${row.session_date}`));

const sessions = [];
for (const quarter of quarters) {
  const quarterId = quarterIds.get(quarter.ordinal);
  if (quarterId === undefined) continue;

  quarter.sundays.forEach((sunday, index) => {
    for (const classId of classIds) {
      if (seen.has(`${classId}|${sunday}`)) continue;
      sessions.push({
        class_id: classId,
        quarter_id: quarterId,
        session_date: sunday,
        week_ordinal: index + 1,
      });
    }
  });
}

if (sessions.length > 0) {
  // Chunked: a single insert of a few thousand rows risks a statement timeout.
  for (let index = 0; index < sessions.length; index += 500) {
    await rest('/class_sessions', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify(sessions.slice(index, index + 500)),
    });
  }
}
console.log(`  sundays     ${seen.size + sessions.length} class-Sundays`);

// 5. Thursday prep sessions, one per Sunday in the calendar.
const allSundays = quarters.flatMap((quarter) =>
  quarter.sundays.map((sunday) => ({ sunday, ordinal: quarter.ordinal })),
);

const existingPrep = await rest(
  `/prep_sessions?school_year_id=eq.${yearId}&select=session_date`,
);
const prepSeen = new Set(existingPrep.map((row) => row.session_date));

const prepRows = allSundays
  .map(({ sunday, ordinal }) => ({
    school_year_id: yearId,
    quarter_id: quarterIds.get(ordinal) ?? null,
    // Thursday of the same week, three days before the Sunday.
    session_date: addDays(sunday, -3),
    mode: 'physical',
    duration_minutes: 90,
  }))
  .filter((row) => !prepSeen.has(row.session_date));

if (prepRows.length > 0) {
  await rest('/prep_sessions', {
    method: 'POST',
    headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(prepRows),
  });
}
console.log(`  thursdays   ${prepSeen.size + prepRows.length} prep sessions`);

console.log(`\n${label} is open. Sign in to add students and workforce.`);
