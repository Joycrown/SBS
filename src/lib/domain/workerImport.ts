import { isValidPhone, normalisePhone, suggestSurname } from './credentials';
import { normaliseHeader, parseCsv } from './csv';

export const WORKER_COLUMNS = [
  'full_name',
  'surname',
  'phone',
  'email',
  'gender',
  'always_remote',
  'class',
  'position',
  'admin',
] as const;

type WorkerColumn = (typeof WORKER_COLUMNS)[number];

const REQUIRED_COLUMNS: readonly WorkerColumn[] = ['full_name', 'phone', 'email'];

const TRUTHY = new Set(['yes', 'true', '1', 'y']);
const FALSY = new Set(['no', 'false', '0', 'n']);

const POSITIONS = new Set(['teacher', 'secretary']);

export interface WorkerRow {
  lineNumber: number;
  fullName: string;
  /** Their starting password. From the `surname` column, or the name's last word when it is blank. */
  surname: string;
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
  /** Given the admin role on import, so they can mark workforce attendance. */
  isAdmin: boolean;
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
  /**
   * Why the file could not be read as a workforce list at all, when that is the case.
   *
   * Distinct from `errors`, which are problems with rows inside a file that was understood. A file
   * saved with semicolons, or a PDF renamed to .csv, produces no row errors — every required column
   * is simply "missing" — and reporting that alone sends someone hunting for columns that are
   * plainly there in their spreadsheet.
   */
  fileProblem: FileProblem | null;
}

export type FileProblemKind =
  | 'empty'
  | 'headers_only'
  | 'wrong_delimiter'
  | 'not_a_csv'
  | 'missing_columns';

export interface FileProblem {
  kind: FileProblemKind;
  message: string;
  /** What to do about it, in the words of someone looking at their own spreadsheet. */
  remedy: string;
}

/** Delimiters a spreadsheet might have used instead of a comma, with how they read to a person. */
const DELIMITERS: ReadonlyArray<readonly [string, string]> = [
  [';', 'semicolons'],
  ['\t', 'tabs'],
  ['|', 'pipes'],
];

/**
 * Why a file yielded no usable columns.
 *
 * Ordered so the most specific explanation wins: a semicolon file and a PDF both look like "every
 * column is missing", but only one of them is fixed by re-saving from Excel.
 */
function diagnoseFile(input: string, missingColumns: readonly string[]): FileProblem | null {
  const text = input.replace(/^﻿/, '').trim();

  if (text === '') {
    return {
      kind: 'empty',
      message: 'That file is empty.',
      remedy: 'Check you saved the spreadsheet before exporting it, then choose the file again.',
    };
  }

  const firstLine = text.split(/\r?\n/)[0] ?? '';

  if (missingColumns.length === 0) {
    // Columns are right, so nothing here is wrong with the file itself.
    return null;
  }

  // A header line using another delimiter: the columns exist, they are just not comma separated.
  for (const [character, name] of DELIMITERS) {
    if (!firstLine.includes(character)) continue;

    const parts = firstLine.split(character).map((part) => normaliseHeader(part.trim()));
    const found = REQUIRED_COLUMNS.filter((column) => parts.includes(column));
    if (found.length < REQUIRED_COLUMNS.length) continue;

    return {
      kind: 'wrong_delimiter',
      message: `That file separates columns with ${name} rather than commas.`,
      remedy:
        'In Excel choose File → Save As and pick "CSV UTF-8 (Comma delimited)". In Google Sheets use File → Download → Comma-separated values.',
    };
  }

  // Nothing resembling a header row. A renamed PDF or spreadsheet lands here.
  if (!firstLine.includes(',')) {
    return {
      kind: 'not_a_csv',
      message: 'That file does not look like a CSV.',
      remedy:
        'Export the spreadsheet as CSV rather than renaming it — an .xlsx or .pdf renamed to .csv cannot be read.',
    };
  }

  return {
    kind: 'missing_columns',
    message: `The header row is missing ${missingColumns.join(', ')}.`,
    remedy:
      'The first row must name the columns. Download the template below to see the expected header.',
  };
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
    return {
      totalRows: rows.length,
      valid: [],
      errors: [],
      missingColumns,
      fileProblem: diagnoseFile(input, missingColumns),
    };
  }

  // Correct headers but nothing under them. Silent until now: the screen showed "0 rows, 0 valid"
  // with no errors and no explanation, which reads as the app having failed rather than the file
  // being empty.
  if (rows.length === 0) {
    return {
      totalRows: 0,
      valid: [],
      errors: [],
      missingColumns: [],
      fileProblem: {
        kind: 'headers_only',
        message: 'That file has the right columns but no people in it.',
        remedy: 'Add a row for each worker beneath the header, then choose the file again.',
      },
    };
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
        // Scientific notation is named for what it is: the number is unrecoverable from it, and
        // "not a valid phone number" would send someone hunting for a typo that is not there.
        message: /e[+-]?\d/i.test(phoneRaw)
          ? `"${phoneRaw}" was saved as a number by the spreadsheet and the real digits are lost. Format the phone column as text and export again.`
          : `"${phoneRaw}" is not a valid Nigerian phone number`,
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

    /*
     * Stricter than always_remote, which reads anything unrecognised as no. This one grants a
     * permission, so a typo must be sent back to be fixed rather than quietly decide whether someone
     * can mark the workforce's attendance.
     */
    const adminRaw = optional(columnAt(row, 'admin'))?.toLowerCase() ?? null;
    if (adminRaw !== null && !TRUTHY.has(adminRaw) && !FALSY.has(adminRaw)) {
      errors.push({
        lineNumber,
        column: 'admin',
        message: `Admin must be yes, no or blank, got "${adminRaw}"`,
      });
    }

    if (errors.length > before) return;
    if (fullName === null || phoneRaw === null || email === null) return;

    valid.push({
      lineNumber,
      fullName,
      // Falls back to the last word of the name when the column is blank, which is right for a name
      // written given-name-first. A file that knows better fills the column and overrides it.
      surname: optional(columnAt(row, 'surname')) ?? suggestSurname(fullName),
      phone: normalisePhone(phoneRaw),
      email,
      gender: genderRaw === 'male' || genderRaw === 'female' ? genderRaw : null,
      isAlwaysRemote: TRUTHY.has(optional(columnAt(row, 'always_remote'))?.toLowerCase() ?? ''),
      classId,
      // Teacher by default when a class is named: a class needs teachers, and DECISIONS.md makes
      // position a label rather than a permission, so the safer default is the common one.
      position: classId === null ? null : positionRaw === 'secretary' ? 'secretary' : 'teacher',
      isAdmin: adminRaw !== null && TRUTHY.has(adminRaw),
    });
  });

  // Import is all-or-nothing, so a single bad row means nothing is importable. Reporting rows as
  // valid alongside errors would understate what the Super Admin has to fix.
  return {
    totalRows: rows.length,
    valid: errors.length > 0 ? [] : valid,
    errors,
    missingColumns: [],
    fileProblem: null,
  };
}

/**
 * What importing these rows will actually do, for the confirmation step.
 *
 * A count of people is not enough to review against: class assignment and always-remote both change
 * how someone is treated afterwards, and both are easy to get wrong in a spreadsheet without it
 * being visible in a row count.
 */
export interface ImportPreview {
  total: number;
  assigned: number;
  unassigned: number;
  alwaysRemote: number;
  /** Given the admin role, which is a permission and so worth seeing before it is granted. */
  admins: number;
  /** Class name to the number of people joining it, for a per-class breakdown. */
  byClass: Array<{ name: string; count: number }>;
}

export function previewImport(
  rows: readonly WorkerRow[],
  classes: readonly ImportClass[],
): ImportPreview {
  const nameById = new Map(classes.map((entry) => [entry.id, entry.name]));
  const counts = new Map<string, number>();

  for (const row of rows) {
    if (row.classId === null) continue;
    const name = nameById.get(row.classId) ?? 'Unknown class';
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  const assigned = rows.filter((row) => row.classId !== null).length;

  return {
    total: rows.length,
    assigned,
    unassigned: rows.length - assigned,
    alwaysRemote: rows.filter((row) => row.isAlwaysRemote).length,
    admins: rows.filter((row) => row.isAdmin).length,
    byClass: [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/**
 * One example row, shown on the import screen as an illustration.
 *
 * Read by a person rather than parsed, so it names a class to show what belongs in that column. The
 * downloadable template leaves it blank — see `workerCsvTemplate`.
 */
export const WORKER_EXAMPLE_ROW =
  'Grace Adeyemi,Adeyemi,08030000002,grace.adeyemi@example.com,female,no,Adults A,teacher,no';

/**
 * What each column means, in the words of someone filling in a spreadsheet.
 *
 * Kept beside the columns themselves so the two cannot drift: a renamed column with a stale note is
 * worse than no note at all.
 */
export const WORKER_COLUMN_NOTES: ReadonlyArray<readonly [WorkerColumn, string]> = [
  ['full_name', 'Required. As it should appear on the roster.'],
  [
    'surname',
    'Optional. Their starting password, so they can sign in before the invitation arrives. A surname shorter than six letters is written twice, so Ale becomes AleAle. Left blank, the last word of the full name is used — fill it in when the name is written surname first.',
  ],
  [
    'phone',
    'Required. Nigerian mobile — this is how they sign in. A spreadsheet drops the leading zero, which is fine; format the column as text if it turns into 2.3E+12.',
  ],
  ['email', 'Required. The invitation is sent here.'],
  ['gender', 'Optional. male or female.'],
  ['always_remote', 'Optional. yes if they attend prep online every week. Defaults to no.'],
  ['class', 'Optional. The exact class name, as it appears on the Classes screen.'],
  ['position', 'Optional. teacher or secretary. Defaults to teacher when a class is named.'],
  [
    'admin',
    'Optional. yes to make them an admin — they can mark attendance on the Workforce attendance screen, and nothing else. no or blank leaves them a worker.',
  ],
];

/**
 * The downloadable template.
 *
 * Both example rows leave class and position blank, so the file validates as-is against any school
 * — including a first-time setup with no classes yet. Naming a real class here would reject the
 * template itself for anyone whose classes are named differently, and the first thing they would
 * meet is an error caused by the example rather than by their own data. The screen's column notes
 * say what to type there.
 */
export function workerCsvTemplate(): string {
  return [
    WORKER_COLUMNS.join(','),
    'Grace Adeyemi,Adeyemi,08030000002,grace.adeyemi@example.com,female,no,,,no',
    'Musa Danjuma,Danjuma,08030000003,musa.danjuma@example.com,male,yes,,,no',
  ].join('\n');
}
