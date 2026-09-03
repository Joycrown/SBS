#!/usr/bin/env node
/**
 * Generates TypeScript from the live schema.
 *
 *   npm run db:types
 *
 * Reads DATABASE_URL from .env.local and passes it to the Supabase CLI directly, rather than
 * relying on shell expansion inside an npm script — npm runs scripts through cmd on Windows,
 * where `$VAR` is not substituted.
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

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

const dbUrl = process.env.DATABASE_URL ?? readEnvValue('.env.local', 'DATABASE_URL');

if (dbUrl === undefined) {
  console.error('DATABASE_URL is not set. Add it to .env.local, then run this again.');
  console.error('Supabase dashboard → Connect → Direct connection, or Settings → Database.');
  process.exit(1);
}

const OUTPUT = 'src/lib/supabase/database.types.ts';

const PROJECT_REF = 'zsuoljilrktzwjnnnegb';
const CLI = process.platform === 'win32' ? 'supabase.cmd' : 'supabase';

function run(args) {
  return execFileSync(CLI, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
}

console.log('Generating types from the live schema...');

/**
 * `--project-id` goes through the management API and needs the CLI logged into the account that
 * owns the project. `--db-url` connects directly but runs the introspection in Docker. Try the
 * API first so the common case needs neither Docker nor a password.
 */
let generated;
const failures = [];

for (const attempt of [
  {
    label: 'project API',
    args: ['gen', 'types', 'typescript', '--project-id', PROJECT_REF, '--schema', 'public'],
  },
  {
    label: 'direct connection',
    args: ['gen', 'types', 'typescript', '--db-url', dbUrl, '--schema', 'public'],
  },
]) {
  try {
    const output = run(attempt.args);
    if (output.includes('export type Database')) {
      generated = output;
      console.log(`  used the ${attempt.label}`);
      break;
    }
    failures.push(`${attempt.label}: ${output.trim().slice(0, 200)}`);
  } catch (error) {
    failures.push(
      `${attempt.label}: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
    );
  }
}

// Last resort: introspect over Postgres ourselves. Neither Docker nor a CLI login is needed, and
// the result is derived from the live database exactly like the CLI's own output.
if (generated === undefined) {
  console.log('  CLI routes unavailable, introspecting directly');

  try {
    generated = await introspect(dbUrl);
  } catch (error) {
    failures.push(
      `introspection: ${error instanceof Error ? error.message.split('\n')[0] : String(error)}`,
    );
  }
}

if (generated === undefined) {
  console.error('Generation failed on every route:\n');
  for (const failure of failures) console.error(`  ${failure}\n`);
  console.error('Fix any one route:');
  console.error('  supabase login          uses the management API, no Docker');
  console.error('  start Docker Desktop    uses the CLI direct connection');
  console.error('  check DATABASE_URL      used by direct introspection');
  process.exit(1);
}

// The CLI reports failures as JSON on stdout with a zero exit code, so the output must be checked.
if (generated.trimStart().startsWith('{')) {
  console.error('The CLI returned an error rather than types:');
  console.error(generated.slice(0, 400));
  process.exit(1);
}

if (!generated.includes('export type Database')) {
  console.error('Output does not look like generated types. Nothing was written.');
  process.exit(1);
}

writeFileSync(OUTPUT, generated);

const tables = [...generated.matchAll(/^ {6}(\w+): \{$/gm)].length;
console.log(`Wrote ${OUTPUT} (${generated.split('\n').length} lines, ~${tables} table shapes).`);

// ---------------------------------------------------------------------------

/** Maps Postgres types to TypeScript. Unknown types fall back to string, which PostgREST sends. */
function tsType(dataType, udtName, enums) {
  if (enums.has(udtName)) {
    return [...(enums.get(udtName) ?? [])].map((value) => `'${value}'`).join(' | ');
  }

  switch (dataType) {
    case 'boolean':
      return 'boolean';
    case 'smallint':
    case 'integer':
    case 'bigint':
    case 'numeric':
    case 'real':
    case 'double precision':
      return 'number';
    case 'json':
    case 'jsonb':
      return 'Json';
    case 'ARRAY':
      return 'string[]';
    default:
      return 'string';
  }
}

async function introspect(connectionString) {
  const { default: pg } = await import('pg');
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();

  try {
    const enumRows = await client.query(`
      select t.typname as name, e.enumlabel as label
      from pg_type t
        join pg_enum e on e.enumtypid = t.oid
        join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public'
      order by t.typname, e.enumsortorder
    `);

    const enums = new Map();
    for (const row of enumRows.rows) {
      enums.set(row.name, [...(enums.get(row.name) ?? []), row.label]);
    }

    const columnRows = await client.query(`
      select c.table_name, c.column_name, c.data_type, c.udt_name,
             c.is_nullable, c.column_default
      from information_schema.columns c
        join information_schema.tables t
          on t.table_name = c.table_name and t.table_schema = c.table_schema
      where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
      order by c.table_name, c.ordinal_position
    `);

    const tablesByName = new Map();
    for (const row of columnRows.rows) {
      tablesByName.set(row.table_name, [...(tablesByName.get(row.table_name) ?? []), row]);
    }

    const lines = [
      'export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];',
      '',
      '/**',
      ' * Generated from the live schema by scripts/gen-types.mjs. Do not edit by hand:',
      ' * run `npm run db:types` after every migration.',
      ' */',
      'export type Database = {',
      '  // supabase-js resolves the client default through this. Without it every row type',
      '  // collapses to never — see the note on Client in typed.ts.',
      '  __InternalSupabase: { PostgrestVersion: "14.15" };',
      '  public: {',
      '    Tables: {',
    ];

    for (const [table, columns] of [...tablesByName.entries()].sort()) {
      lines.push(`      ${table}: {`);

      for (const section of ['Row', 'Insert', 'Update']) {
        lines.push(`        ${section}: {`);

        for (const column of columns) {
          const type = tsType(column.data_type, column.udt_name, enums);
          const nullable = column.is_nullable === 'YES';
          // Insert may omit anything with a default or that accepts null; Update may omit all.
          const optional =
            section === 'Update' ||
            (section === 'Insert' && (nullable || column.column_default !== null));

          lines.push(
            `          ${column.column_name}${optional ? '?' : ''}: ${type}${nullable ? ' | null' : ''};`,
          );
        }

        lines.push('        };');
      }

      // Required on every table: postgrest-js checks for it, and a table without one fails the
      // schema constraint, which silently widens every row in the database to never. Left empty
      // because nothing here resolves embedded joins from the type — those are cast at the call site.
      lines.push('        Relationships: [];');
      lines.push('      };');
    }

    lines.push(
      '    };',
      '    Views: Record<never, never>;',
      // The RLS helpers, declared by hand: they are called from policies rather than from the
      // client, but an empty Functions block makes postgrest-js widen every row type to never.
      '    Functions: {',
      '      current_profile_id: { Args: never; Returns: string };',
      '      find_contact_matches: {',
      '        Args: {',
      '          p_phone: string | null;',
      '          p_email: string | null;',
      '          p_exclude_student: string | null;',
      '          p_exclude_visitor: string | null;',
      '        };',
      '        Returns: Array<{',
      '          kind: string;',
      '          id: string;',
      '          full_name: string;',
      '          field: string;',
      '          class_name: string | null;',
      '        }>;',
      '      };',
      '      has_open_enrollment: { Args: { p_student_id: string }; Returns: boolean };',
      '      enrolled_name_match: {',
      '        Args: { p_full_name: string; p_exclude_student: string | null };',
      '        Returns: Array<{ student_id: string; full_name: string; class_name: string }>;',
      '      };',
      '      is_super_admin: { Args: never; Returns: boolean };',
      '      log_field_change: {',
      '        Args: {',
      '          p_table: string;',
      '          p_entity_id: string;',
      '          p_field: string;',
      '          p_old: string;',
      '          p_new: string;',
      '        };',
      '        Returns: undefined;',
      '      };',
      '      my_class_ids: { Args: never; Returns: string[] };',
      // Declared here rather than in the output file: this block is written from scratch on every
      // run, so anything added to database.types.ts by hand is silently lost the next time.
      '      /**',
      '       * Profile, roles, assignment, active year and current quarter in one round trip. `Json`',
      '       * rather than a row shape: it composes a jsonb object, and core.ts narrows it where read.',
      '       */',
      '      session_bootstrap: { Args: { on_date: string }; Returns: Json };',
      '      session_is_open: { Args: { session_date: string }; Returns: boolean };',
      '    };',
    );
    lines.push('    Enums: {');
    for (const [name, values] of [...enums.entries()].sort()) {
      lines.push(`      ${name}: ${values.map((value) => `'${value}'`).join(' | ')};`);
    }
    // CompositeTypes completes the shape postgrest-js expects of a schema. Omitting it fails the
    // GenericSchema constraint, and every row type silently widens to never.
    lines.push('    };', '    CompositeTypes: Record<never, never>;', '  };', '};', '');

    return lines.join('\n');
  } finally {
    await client.end();
  }
}
