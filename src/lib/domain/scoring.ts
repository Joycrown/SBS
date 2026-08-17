export const ATTENDANCE_MARKS = {
  present: 15,
  late: 5,
  absent: 0,
} as const;

export type AttendanceStatus = keyof typeof ATTENDANCE_MARKS;

export const MAX_PARTICIPATION = 20;
export const MAX_CLASSWORK = 15;
export const MAX_ATTENDANCE = ATTENDANCE_MARKS.present;
export const MAX_SESSION_SCORE = MAX_ATTENDANCE + MAX_PARTICIPATION + MAX_CLASSWORK;

export interface RegisterScores {
  attendance: AttendanceStatus;
  participation: number;
  classwork: number;
}

export function attendanceMark(status: AttendanceStatus): number {
  return ATTENDANCE_MARKS[status];
}

export function isAbsent(status: AttendanceStatus): boolean {
  return status === 'absent';
}

export function sessionScore({ attendance, participation, classwork }: RegisterScores): number {
  if (isAbsent(attendance)) return 0;

  return (
    attendanceMark(attendance) +
    clampScore(participation, MAX_PARTICIPATION) +
    clampScore(classwork, MAX_CLASSWORK)
  );
}

function clampScore(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.trunc(value), max);
}
