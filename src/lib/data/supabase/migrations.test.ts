import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The Supabase CLI identifies a migration by the digits before the first underscore and records
// only that in its history table. Two files sharing a number look like one migration, so
// `supabase db push` can no longer tell which of them a database has. It does not warn about this
// itself: it lists both and fails later.
const MIGRATION_FILE = /^([0-9]+)_.+\.sql$/;

const files = readdirSync(fileURLToPath(new URL('../../../../supabase/migrations', import.meta.url)))
  .filter((name) => name.endsWith('.sql'))
  .sort();

describe('migration files', () => {
  it('are all named <number>_<name>.sql', () => {
    expect(files.filter((name) => !MIGRATION_FILE.test(name))).toEqual([]);
  });

  it('each have a number no other file uses', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];

    for (const name of files) {
      const version = MIGRATION_FILE.exec(name)?.[1] ?? name;
      const other = seen.get(version);
      if (other !== undefined) clashes.push(`${other} and ${name}`);
      seen.set(version, name);
    }

    expect(clashes).toEqual([]);
  });
});
