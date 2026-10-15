import type { AttendanceStatus, ClassPosition, EnrollmentEndReason } from '@/lib/data/types';

/**
 * Display text for stored enum values. Screens must never render the raw value: `moved_category`
 * is a database detail, not something to show a secretary.
 */
export const END_REASON_LABEL: Record<EnrollmentEndReason, string> = {
  year_ended: 'Year ended',
  moved_category: 'Moved category',
  moved_class: 'Moved class',
  left_school: 'Left school',
  removed: 'Removed',
};

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  present: 'Present',
  late: 'Late',
  absent: 'Absent',
};

/** DECISIONS.md: position is a label. Both may record the register. */
export const POSITION_LABEL: Record<ClassPosition, string> = {
  teacher: 'Teacher',
  secretary: 'Secretary',
};
