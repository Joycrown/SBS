import { isValidPhone, normalisePhone } from './credentials';
import { normaliseHeader, parseCsv } from './csv';

export const WORKER_COLUMNS = [
  'full_name',
  'phone',
  'email',
  'gender',
  'always_remote',
  'class',
  'position',
] as const;

type WorkerColumn = (typeof WORKER_COLUMNS)[number];

const REQUIRED_COLUMNS: readonly WorkerColumn[] = ['full_name', 'phone', 'email'];

const TRUTHY = new Set(['yes', 'true', '1', 'y']);

const POSITIONS = new Set(['teacher', 'secretary']);

export interface WorkerRow {
  lineNumber: number;
  fullName: string;
  phone: string;
  email: string;
  gender: 'male' | 'female' | null;
  isAlwaysRemote: boolean;
  /**
   * The class named in the file, resolved to an id. Null when the column is blank — the worker is
   * created unassigned, which is valid.
   */
  classId: string | null;
  position: 'teacher' | 'secretary' | null;
}

export interface WorkerRowError {
  lineNumber: number;
  column: string;
  message: string;
}

export interface WorkerImportReport {
  totalRows: number;
  valid: WorkerRow[];
  errors: WorkerRowError[];
  missingColumns: string[];
}

function optional(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

/** A class the file may name, matched case-insensitively so "adults a" finds "Adults A". */
export interface ImportClass {
  id: string;
  name: string;
}

/**
 * Phone and email are required for workforce, and a duplicate phone is an error rather than a
 * warning: DECISIONS.md makes phone the login identifier, so a repeat is an auth collision.
 *
 * Class and position are optional. A named class must exist — a typo is an error rather than a
 * silently unassigned worker, since nothing on the roster would show what went wrong.
 */
export function validateWorkerCsv(
  input: string,
  existingPhones: readonly string[] = [],
  classes: readonly ImportClass[] = [],
): WorkerImportReport {
  const { headers, rows } = parseCsv(input);
  const normalised = headers.map(normaliseHeader);

  const missingColumns = REQUIRED_COLUMNS.filter((column) => !normalised.includes(column));
  if (missingColumns.length > 0) {
    return { totalRows: rows.length, valid: [], errors: [], missingColumns };
  }

  const columnAt = (row: string[], column: WorkerColumn): string | undefined => {
    const index = normalised.indexOf(column);
    return index === -1 ? undefined : row[index];
  };

  const errors: WorkerRowError[] = [];
  const valid: WorkerRow[] = [];

  const taken = new Set(existingPhones.map(normalisePhone));
  const seenPhones = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  // Lowercased, so a file written as "adults a" matches the class named "Adults A".
  const byClassName = new Map(classes.map((entry) => [entry.name.toLowerCase(), entry.id]));

  rows.forEach((row, index) => {
    const lineNumber = index + 2;
    const before = errors.length;

    const fullName = optional(columnAt(row, 'full_name'));
    if (fullName === null) {
      errors.push({ lineNumber, column: 'full_name', message: 'Full name is required' });
    }

    const phoneRaw = optional(columnAt(row, 'phone'));
    if (phoneRaw === null) {
      errors.push({ lineNumber, column: 'phone', message: 'Phone is required for workforce' });
    } else if (!isValidPhone(phoneRaw)) {
      errors.push({
        lineNumber,
        column: 'phone',
        message: `"${phoneRaw}" is not a valid Nigerian phone number`,
      });
    }

    const email = optional(columnAt(row, 'email'));
    if (email === null) {
      errors.push({ lineNumber, column: 'email', message: 'Email is required for workforce' });
    } else if (!email.includes('@') || email.startsWith('@') || email.endsWith('@')) {
      errors.push({ lineNumber, column: 'email', message: `"${email}" is not a valid email` });
    }

    const genderRaw = optional(columnAt(row, 'gender'))?.toLowerCase() ?? null;
    if (genderRaw !== null && genderRaw !== 'male' && genderRaw !== 'female') {
      errors.push({
        lineNumber,
        column: 'gender',
        message: `Gender must be male, female or blank, got "${genderRaw}"`,
      });
    }

    if (phoneRaw !== null && isValidPhone(phoneRaw)) {
      const phone = normalisePhone(phoneRaw);
      const earlier = seenPhones.get(phone);

      if (earlier !== undefined) {
        errors.push({
          lineNumber,
          column: 'phone',
          message: `Phone repeats row ${earlier}; each worker needs their own login`,
        });
      } else if (taken.has(phone)) {
        errors.push({
          lineNumber,
          column: 'phone',
          message: 'A worker already uses this phone number',
        });
      }
      seenPhones.set(phone, lineNumber);
    }

    if (email !== null) {
      const key = email.toLowerCase();
      const earlier = seenEmails.get(key);
      if (earlier !== undefined) {
        errors.push({ lineNumber, column: 'email', message: `Email repeats row ${earlier}` });
      }
      seenEmails.set(key, lineNumber);
    }

    // A named class must exist. Ignoring a typo would create the worker unassigned with nothing on
    // the roster to say why, which is harder to notice than a rejected file.
    const classRaw = optional(columnAt(row, 'class'));
    let classId: string | null = null;

    if (classRaw !== null) {
      const match = byClassName.get(classRaw.toLowerCase());
      if (match === undefined) {
        errors.push({
          lineNumber,
          column: 'class',
          message:
            classes.length === 0
              ? 'No classes exist for this school year yet, so nobody can be assigned'
              : `No class named "${classRaw}". Known classes: ${classes.map((entry) => entry.name).join(', ')}`,
        });
      } else {
        classId = match;
      }
    }

    const positionRaw = optional(columnAt(row, 'position'))?.toLowerCase() ?? null;
    if (positionRaw !== null && !POSITIONS.has(positionRaw)) {
      errors.push({
        lineNumber,
        column: 'position',
        message: `Position must be teacher, secretary or blank, got "${positionRaw}"`,
      });
    }

    // A position without a class has nothing to apply to, and reads as an assignment that silently
    // did not happen.
    if (positionRaw !== null && classRaw === null) {
      errors.push({
        lineNumber,
        column: 'class',
        message: 'A position needs a class. Name the class, or leave the position blank',
      });
    }

    if (errors.length > before) return;
    if (fullName === null || phoneRaw === null || email === null) return;

    valid.push({
      lineNumber,
      fullName,
      phone: normalisePhone(phoneRaw),
      email,
      gender: genderRaw === 'male' || genderRaw === 'female' ? genderRaw : null,
      isAlwaysRemote: TRUTHY.has(optional(columnAt(row, 'always_remote'))?.toLowerCase() ?? ''),
      classId,
      // Teacher by default when a class is named: a class needs teachers, and DECISIONS.md makes
      // position a label rather than a permission, so the safer default is the common one.
      position: classId === null ? null : positionRaw === 'secretary' ? 'secretary' : 'teacher',
    });
  });

  // Import is all-or-nothing, so a single bad row means nothing is importable. Reporting rows as
  // valid alongside errors would understate what the Super Admin has to fix.
  return {
    totalRows: rows.length,
    valid: errors.length > 0 ? [] : valid,
    errors,
    missingColumns: [],
  };
}

/** One example row, shown on the import screen and reused in the template. */
export const WORKER_EXAMPLE_ROW =
  'Grace Adeyemi,08030000002,grace.adeyemi@example.com,female,no,Adults A,teacher';

/**
 * What each column means, in the words of someone filling in a spreadsheet.
 *
 * Kept beside the columns themselves so the two cannot drift: a renamed column with a stale note is
 * worse than no note at all.
 */
export const WORKER_COLUMN_NOTES: ReadonlyArray<readonly [WorkerColumn, string]> = [
  ['full_name', 'Required. As it should appear on the roster.'],
  ['phone', 'Required. 11 digits, Nigerian mobile — this is how they sign in.'],
  ['email', 'Required. The invitation is sent here.'],
  ['gender', 'Optional. male or female.'],
  ['always_remote', 'Optional. yes if they attend prep online every week. Defaults to no.'],
  ['class', 'Optional. The exact class name, as it appears on the Classes screen.'],
  ['position', 'Optional. teacher or secretary. Defaults to teacher when a class is named.'],
];

export function workerCsvTemplate(): string {
  return [
    WORKER_COLUMNS.join(','),
    WORKER_EXAMPLE_ROW,
    // Second row leaves class and position blank, showing that assignment is optional.
    'Musa Danjuma,08030000003,musa.danjuma@example.com,male,yes,,',
  ].join('\n');
}
