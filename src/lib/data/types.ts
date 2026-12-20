export type CategoryCode = 'adults' | 'youths' | 'teenagers' | 'children';
/**
 * super_admin: the whole school. admin: marks workforce attendance only. workforce: their own class.
 */
export type AppRole = 'super_admin' | 'admin' | 'workforce';
export type ClassPosition = 'teacher' | 'secretary';
export type AttendanceStatus = 'present' | 'late' | 'absent';
export type PrepSessionMode = 'physical' | 'online' | 'combined';
export type PrepAttendanceSource = 'manual' | 'self_checkin' | 'webhook' | 'auto_absent';
export type PassRequestStatus = 'requested' | 'granted' | 'consumed' | 'expired';
export type Gender = 'male' | 'female';
export type SchoolYearStatus = 'draft' | 'active' | 'closed';
export type EnrollmentEndReason =
  | 'year_ended'
  | 'moved_category'
  | 'moved_class'
  | 'left_school'
  | 'removed';
export type InvitationStatus = 'pending' | 'claimed' | 'expired' | 'revoked';
export type AuditAction = 'insert' | 'update' | 'delete';

/** ISO date, `YYYY-MM-DD`. */
export type DateOnly = string;
/** ISO 8601 timestamp with offset. */
export type Timestamp = string;
export type Uuid = string;

export interface SchoolYear {
  id: Uuid;
  label: string;
  startsOn: DateOnly;
  endsOn: DateOnly;
  status: SchoolYearStatus;
  freeThursdayAllowance: number;
  weeklyGrantAllowance: number;
  createdAt: Timestamp;
}

export interface Quarter {
  id: Uuid;
  schoolYearId: Uuid;
  ordinal: 1 | 2 | 3 | 4;
  label: string;
  startsOn: DateOnly;
  endsOn: DateOnly;
  /** Lessons excluding the revision Sunday, so total weeks is this plus one. */
  lessonCount: 12 | 13;
  createdAt: Timestamp;
}

export interface Profile {
  id: Uuid;
  authUserId: Uuid | null;
  fullName: string;
  /** The word in `fullName` that is their surname, so letters can find their first name. */
  surname: string | null;
  phone: string;
  email: string;
  gender: Gender | null;
  isAlwaysRemote: boolean;
  isActive: boolean;
  createdAt: Timestamp;
}

export interface ProfileRole {
  profileId: Uuid;
  role: AppRole;
  grantedAt: Timestamp;
}

export interface Invitation {
  id: Uuid;
  profileId: Uuid;
  status: InvitationStatus;
  expiresAt: Timestamp;
  claimedAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface Category {
  id: Uuid;
  code: CategoryCode;
  name: string;
  displayOrder: number;
}

export interface Class {
  id: Uuid;
  schoolYearId: Uuid;
  categoryId: Uuid;
  name: string;
  capacity: number;
  /** Archived classes keep their records, are not carried into the next year, and take nobody new. */
  isArchived: boolean;
  createdAt: Timestamp;
  /** Last year's class this one was carried over from, or null for a class opened fresh. */
  carriedFromClassId: Uuid | null;
}

export interface ClassAssignment {
  id: Uuid;
  classId: Uuid;
  profileId: Uuid;
  schoolYearId: Uuid;
  position: ClassPosition;
  createdAt: Timestamp;
}

export interface Student {
  id: Uuid;
  studentCode: string;
  fullName: string;
  gender: Gender;
  dobDay: number | null;
  dobMonth: number | null;
  /** Recorded for Children and Teenagers only; Adults and Youths give day and month. */
  dobYear: number | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  occupation: string | null;
  guardianName: string | null;
  guardianPhone: string | null;
  isActive: boolean;
  convertedFromVisitorId: Uuid | null;
  createdAt: Timestamp;
}

export interface Enrollment {
  id: Uuid;
  studentId: Uuid;
  classId: Uuid;
  schoolYearId: Uuid;
  startedOn: DateOnly;
  endedOn: DateOnly | null;
  endReason: EnrollmentEndReason | null;
  createdAt: Timestamp;
}

export interface ClassSession {
  id: Uuid;
  classId: Uuid;
  quarterId: Uuid;
  sessionDate: DateOnly;
  weekOrdinal: number;
  offeringAmount: number | null;
  lockedAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface RegisterEntry {
  id: Uuid;
  classSessionId: Uuid;
  studentId: Uuid;
  attendance: AttendanceStatus;
  participationScore: number;
  classworkScore: number;
  recordedBy: Uuid | null;
  recordedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Visitor {
  id: Uuid;
  classId: Uuid;
  schoolYearId: Uuid;
  fullName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  gender: Gender | null;
  heardFrom: string | null;
  invitedBy: string | null;
  firstSeenOn: DateOnly;
  convertedStudentId: Uuid | null;
  recordedBy: Uuid | null;
  createdAt: Timestamp;
}

export interface VisitorAttendance {
  id: Uuid;
  visitorId: Uuid;
  classSessionId: Uuid;
  attendance: AttendanceStatus;
  participationScore: number;
  classworkScore: number;
  recordedBy: Uuid | null;
  recordedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PrepSession {
  id: Uuid;
  schoolYearId: Uuid;
  quarterId: Uuid | null;
  sessionDate: DateOnly;
  mode: PrepSessionMode;
  durationMinutes: number | null;
  livekitRoom: string | null;
  /** When a Super Admin opened the session. Null means the class has not begun. */
  startedAt: Timestamp | null;
  startedBy: Uuid | null;
  endedAt: Timestamp | null;
  createdAt: Timestamp;
}

export interface PassRequest {
  id: Uuid;
  prepSessionId: Uuid;
  profileId: Uuid;
  status: PassRequestStatus;
  /** False when a Super Admin granted an extra pass instead of the worker spending one. */
  consumedAllowance: boolean;
  grantedBy: Uuid | null;
  requestedAt: Timestamp;
}

export interface PrepAttendance {
  id: Uuid;
  prepSessionId: Uuid;
  profileId: Uuid;
  status: AttendanceStatus;
  minutesPresent: number;
  freeThursdayUsed: boolean;
  source: PrepAttendanceSource;
  markedBy: Uuid | null;
  recordedAt: Timestamp;
}

export interface SundayAttendance {
  id: Uuid;
  schoolYearId: Uuid;
  quarterId: Uuid | null;
  profileId: Uuid;
  sessionDate: DateOnly;
  status: AttendanceStatus;
  markedBy: Uuid | null;
  recordedAt: Timestamp;
}

export interface AuditLogEntry {
  id: number;
  actorProfileId: Uuid | null;
  action: AuditAction;
  entityTable: string;
  entityId: string;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  occurredAt: Timestamp;
}
