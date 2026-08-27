import type { AttendanceStatus, EnrollmentEndReason } from '@/lib/data/types';

/**
 * Display text for stored enum values. Screens must never render the raw value: `moved_category`
 * is a database detail, not something to show a secretary.
 */
export const END_REASON_LABEL: Record<EnrollmentEndReason, string> = {
  year_ended: 'Year ended',
  moved_category: 'Moved category',
  left_school: 'Left school',
  removed: 'Removed',
};

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  present: 'Present',
  late: 'Late',
  absent: 'Absent',
};
