import type { AttendanceStatus } from '@/lib/data/types';
import { MAX_CLASSWORK, MAX_PARTICIPATION, sessionScore } from './scoring';

export type RowSaveState = 'clean' | 'saving' | 'saved' | 'failed';

export interface RegisterRowState {
  studentId: string;
  attendance: AttendanceStatus | null;
  participation: number | null;
  classwork: number | null;
  save: RowSaveState;
}

export interface RegisterTotals {
  present: number;
  late: number;
  absent: number;
  unrecorded: number;
  averageScore: number;
  recordedCount: number;
}

export function rowScore(row: RegisterRowState): number {
  if (row.attendance === null) return 0;

  return sessionScore({
    attendance: row.attendance,
    participation: row.participation ?? 0,
    classwork: row.classwork ?? 0,
  });
}

export function isRecorded(row: RegisterRowState): boolean {
  return row.attendance !== null;
}

/**
 * Visitors who turned up, counted separately from the class.
 *
 * Deliberately not folded into `totals`: present, late and absent describe the enrolled roster, and
 * the class average is the mean of enrolled students' scores. A visitor is not on the roster, so
 * counting one as present would inflate attendance against a denominator they are not part of, and
 * their score would move an average that is meant to describe the class.
 *
 * Late counts as attended, matching how attendance reads everywhere else in the app.
 */
export function visitorsPresent(rows: readonly RegisterRowState[]): number {
  return rows.filter((row) => row.attendance === 'present' || row.attendance === 'late').length;
}

export function totals(rows: readonly RegisterRowState[]): RegisterTotals {
  const counts = { present: 0, late: 0, absent: 0 };
  let scoreSum = 0;
  let recorded = 0;

  for (const row of rows) {
    if (row.attendance === null) continue;

    counts[row.attendance] += 1;
    scoreSum += rowScore(row);
    recorded += 1;
  }

  return {
    ...counts,
    unrecorded: rows.length - recorded,
    recordedCount: recorded,
    averageScore: recorded === 0 ? 0 : scoreSum / recorded,
  };
}

/**
 * Marking absent zeroes both scores, since a student cannot participate in a session they did not
 * attend. Restoring attendance leaves them at zero rather than resurrecting earlier values, so the
 * teacher re-enters deliberately.
 */
export function applyAttendance(
  row: RegisterRowState,
  attendance: AttendanceStatus,
): RegisterRowState {
  if (attendance === 'absent') {
    return { ...row, attendance, participation: 0, classwork: 0 };
  }

  return { ...row, attendance };
}

export function applyParticipation(row: RegisterRowState, value: number | null): RegisterRowState {
  if (row.attendance === 'absent') return row;
  return { ...row, participation: clamp(value, MAX_PARTICIPATION) };
}

export function applyClasswork(row: RegisterRowState, value: number | null): RegisterRowState {
  if (row.attendance === 'absent') return row;
  return { ...row, classwork: clamp(value, MAX_CLASSWORK) };
}

/** Fills only unrecorded rows, so scores already entered are never overwritten. */
export function markAllPresent(rows: readonly RegisterRowState[]): RegisterRowState[] {
  return rows.map((row) => (row.attendance === null ? { ...row, attendance: 'present' } : row));
}

export function scoresLocked(row: RegisterRowState): boolean {
  return row.attendance === 'absent';
}

function clamp(value: number | null, max: number): number | null {
  if (value === null) return null;
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.trunc(value), max);
}

export function parseOffering(raw: string): { amount: number | null; error: string | null } {
  const trimmed = raw.trim().replace(/,/g, '');
  if (trimmed === '') return { amount: null, error: null };

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) return { amount: null, error: 'Enter a valid amount' };
  if (parsed < 0) return { amount: null, error: 'Offering cannot be negative' };

  return { amount: Math.round(parsed * 100) / 100, error: null };
}

export function formatNaira(amount: number | null): string {
  if (amount === null) return '—';

  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
