import type { CategoryCode, Gender } from '@/lib/data/types';
import { isValidPhone, normalisePhone } from './credentials';
import { normaliseHeader, parseCsv } from './csv';

export const STUDENT_COLUMNS = [
  'full_name',
  'gender',
  'category',
  'class',
  'dob_day',
  'dob_month',
  'dob_year',
  'phone',
  'email',
  'address',
  'occupation',
  'guardian_name',
  'guardian_phone',
] as const;

export type StudentColumn = (typeof STUDENT_COLUMNS)[number];

const REQUIRED_COLUMNS: readonly StudentColumn[] = ['full_name', 'gender', 'category', 'class'];

const CATEGORY_BY_LABEL: Record<string, CategoryCode> = {
  adults: 'adults',
  adult: 'adults',
  youths: 'youths',
  youth: 'youths',
  teenagers: 'teenagers',
  teenager: 'teenagers',
  teens: 'teenagers',
  children: 'children',
  child: 'children',
};

/** Children and Teenagers must give a full date of birth and a guardian. */
const MINOR_CATEGORIES: readonly CategoryCode[] = ['children', 'teenagers'];

export interface ImportRow {
  /** 1-based row number as it appears in the file, counting the header as row 1. */
  lineNumber: number;
  fullName: string;
  gender: Gender;
  categoryCode: CategoryCode;
  className: string;
  dobDay: number | null;
  dobMonth: number | null;
  dobYear: number | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  occupation: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
}

export interface RowError {
  lineNumber: number;
  column: string;
  message: string;
}

export interface DuplicateWarning {
  lineNumber: number;
  fullName: string;
  reason: 'within_file' | 'existing_student';
  matchedLine?: number;
}

export interface ImportReport {
  totalRows: number;
  valid: ImportRow[];
  errors: RowError[];
  duplicates: DuplicateWarning[];
  missingColumns: string[];
}

export interface ExistingStudent {
  fullName: string;
  categoryCode: CategoryCode;
  dobDay: number | null;
  dobMonth: number | null;
}

function duplicateKey(
  fullName: string,
  category: CategoryCode,
  day: number | null,
  month: number | null,
): string {
  return [fullName.trim().toLowerCase(), category, day ?? '', month ?? ''].join('|');
}

function optional(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  return trimmed === '' ? null : trimmed;
}

function parseNumber(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : Number.NaN;
}

export function validateStudentCsv(
  input: string,
  existing: readonly ExistingStudent[] = [],
): ImportReport {
  const { headers, rows } = parseCsv(input);
  const normalised = headers.map(normaliseHeader);

  const missingColumns = REQUIRED_COLUMNS.filter((column) => !normalised.includes(column));
  if (missingColumns.length > 0) {
    return { totalRows: rows.length, valid: [], errors: [], duplicates: [], missingColumns };
  }

  const columnAt = (row: string[], column: StudentColumn): string | undefined => {
    const index = normalised.indexOf(column);
    return index === -1 ? undefined : row[index];
  };

  const errors: RowError[] = [];
  const duplicates: DuplicateWarning[] = [];
  const valid: ImportRow[] = [];

  const existingKeys = new Set(
    existing.map((student) =>
      duplicateKey(student.fullName, student.categoryCode, student.dobDay, student.dobMonth),
    ),
  );
  const seenInFile = new Map<string, number>();

  rows.forEach((row, index) => {
    const lineNumber = index + 2;
    const before = errors.length;

    const fullName = optional(columnAt(row, 'full_name'));
    if (fullName === null) {
      errors.push({ lineNumber, column: 'full_name', message: 'Full name is required' });
    }

    const genderRaw = optional(columnAt(row, 'gender'))?.toLowerCase() ?? null;
    if (genderRaw !== 'male' && genderRaw !== 'female') {
      errors.push({
        lineNumber,
        column: 'gender',
        message: `Gender must be male or female, got "${genderRaw ?? ''}"`,
      });
    }

    const categoryRaw = optional(columnAt(row, 'category'))?.toLowerCase() ?? '';
    const categoryCode = CATEGORY_BY_LABEL[categoryRaw];
    if (categoryCode === undefined) {
      errors.push({
        lineNumber,
        column: 'category',
        message: `Unknown category "${categoryRaw}"`,
      });
    }

    const className = optional(columnAt(row, 'class'));
    if (className === null) {
      errors.push({ lineNumber, column: 'class', message: 'Class is required' });
    }

    const dobDay = parseNumber(optional(columnAt(row, 'dob_day')));
    const dobMonth = parseNumber(optional(columnAt(row, 'dob_month')));
    const dobYear = parseNumber(optional(columnAt(row, 'dob_year')));

    if (dobDay !== null && (Number.isNaN(dobDay) || dobDay < 1 || dobDay > 31)) {
      errors.push({ lineNumber, column: 'dob_day', message: 'Day of birth must be 1 to 31' });
    }
    if (dobMonth !== null && (Number.isNaN(dobMonth) || dobMonth < 1 || dobMonth > 12)) {
      errors.push({ lineNumber, column: 'dob_month', message: 'Month of birth must be 1 to 12' });
    }
    if (dobYear !== null && (Number.isNaN(dobYear) || dobYear < 1900 || dobYear > 2100)) {
      errors.push({ lineNumber, column: 'dob_year', message: 'Year of birth is out of range' });
    }
    if ((dobDay === null) !== (dobMonth === null)) {
      errors.push({
        lineNumber,
        column: 'dob_day',
        message: 'Give both day and month of birth, or neither',
      });
    }

    const phone = optional(columnAt(row, 'phone'));
    if (phone !== null && !isValidPhone(phone)) {
      errors.push({ lineNumber, column: 'phone', message: `"${phone}" is not a valid phone` });
    }

    const email = optional(columnAt(row, 'email'));
    if (email !== null && !email.includes('@')) {
      errors.push({ lineNumber, column: 'email', message: `"${email}" is not a valid email` });
    }

    const guardianName = optional(columnAt(row, 'guardian_name'));
    const guardianPhone = optional(columnAt(row, 'guardian_phone'));

    if (categoryCode !== undefined && MINOR_CATEGORIES.includes(categoryCode)) {
      if (guardianName === null) {
        errors.push({
          lineNumber,
          column: 'guardian_name',
          message: 'Children and teenagers need a guardian name',
        });
      }
      if (dobYear === null) {
        errors.push({
          lineNumber,
          column: 'dob_year',
          message: 'Children and teenagers need a full date of birth',
        });
      }
    }

    if (guardianPhone !== null && !isValidPhone(guardianPhone)) {
      errors.push({
        lineNumber,
        column: 'guardian_phone',
        message: `"${guardianPhone}" is not a valid phone`,
      });
    }

    if (errors.length > before) return;
    if (fullName === null || categoryCode === undefined || className === null) return;
    if (genderRaw !== 'male' && genderRaw !== 'female') return;

    const key = duplicateKey(fullName, categoryCode, dobDay, dobMonth);
    const earlier = seenInFile.get(key);

    if (earlier !== undefined) {
      duplicates.push({ lineNumber, fullName, reason: 'within_file', matchedLine: earlier });
    } else if (existingKeys.has(key)) {
      duplicates.push({ lineNumber, fullName, reason: 'existing_student' });
    }
    seenInFile.set(key, lineNumber);

    valid.push({
      lineNumber,
      fullName,
      gender: genderRaw,
      categoryCode,
      className,
      dobDay,
      dobMonth,
      dobYear,
      phone: phone === null ? null : normalisePhone(phone),
      email,
      address: optional(columnAt(row, 'address')),
      occupation: optional(columnAt(row, 'occupation')),
      guardianName,
      guardianPhone: guardianPhone === null ? null : normalisePhone(guardianPhone),
    });
  });

  return { totalRows: rows.length, valid, errors, duplicates, missingColumns: [] };
}

export function csvTemplate(): string {
  const example = [
    'Adebayo Okafor,male,Adults,Adults A,14,3,,08030001111,adebayo@example.com,12 Church Road Ibadan,Trader,,',
    'Chiamaka Eze,female,Children,Children A,2,9,2016,,,4 Oke-Ado Street,,Ngozi Eze,08030002222',
  ];

  return [STUDENT_COLUMNS.join(','), ...example].join('\n');
}
