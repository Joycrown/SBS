import type {
  AuditLogEntry,
  Category,
  Class,
  ClassAssignment,
  ClassSession,
  Enrollment,
  Invitation,
  PassRequest,
  PrepAttendance,
  PrepSession,
  Profile,
  Quarter,
  RegisterEntry,
  SchoolYear,
  Student,
  SundayAttendance,
  Visitor,
  VisitorAttendance,
} from '@/lib/data/types';
import type { Row } from './typed';

/**
 * The database speaks snake_case and the domain speaks camelCase. Mapping in one place keeps the
 * boundary explicit: no screen ever sees a database column name.
 */

export function toSchoolYear(row: Row<'school_years'>): SchoolYear {
  return {
    id: row.id,
    label: row.label,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    status: row.status,
    freeThursdayAllowance: row.free_thursday_allowance,
    weeklyGrantAllowance: row.weekly_grant_allowance,
    createdAt: row.created_at,
  };
}

export function toQuarter(row: Row<'quarters'>): Quarter {
  return {
    id: row.id,
    schoolYearId: row.school_year_id,
    ordinal: row.ordinal as Quarter['ordinal'],
    label: row.label,
    startsOn: row.starts_on,
    endsOn: row.ends_on,
    lessonCount: row.lesson_count as Quarter['lessonCount'],
    createdAt: row.created_at,
  };
}

export function toCategory(row: Row<'categories'>): Category {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    displayOrder: row.display_order,
  };
}

export function toClass(row: Row<'classes'>): Class {
  return {
    id: row.id,
    schoolYearId: row.school_year_id,
    categoryId: row.category_id,
    name: row.name,
    capacity: row.capacity,
    isArchived: row.is_archived,
    createdAt: row.created_at,
    // Absent rather than null on a database without 0025, so the app still loads before it is applied.
    carriedFromClassId: row.carried_from_class_id ?? null,
  };
}

export function toProfile(row: Row<'profiles'>): Profile {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    fullName: row.full_name,
    surname: row.surname,
    phone: row.phone,
    email: row.email,
    gender: row.gender,
    isAlwaysRemote: row.is_always_remote,
    isActive: row.is_active,
    createdAt: row.created_at,
  };
}

export function toClassAssignment(row: Row<'class_assignments'>): ClassAssignment {
  return {
    id: row.id,
    classId: row.class_id,
    profileId: row.profile_id,
    schoolYearId: row.school_year_id,
    position: row.position,
    createdAt: row.created_at,
  };
}

export function toStudent(row: Row<'students'>): Student {
  return {
    id: row.id,
    studentCode: row.student_code,
    fullName: row.full_name,
    gender: row.gender,
    dobDay: row.dob_day,
    dobMonth: row.dob_month,
    dobYear: row.dob_year,
    phone: row.phone,
    email: row.email,
    address: row.address,
    occupation: row.occupation,
    guardianName: row.guardian_name,
    guardianPhone: row.guardian_phone,
    isActive: row.is_active,
    convertedFromVisitorId: row.converted_from_visitor_id,
    createdAt: row.created_at,
  };
}

export function toEnrollment(row: Row<'enrollments'>): Enrollment {
  return {
    id: row.id,
    studentId: row.student_id,
    classId: row.class_id,
    schoolYearId: row.school_year_id,
    startedOn: row.started_on,
    endedOn: row.ended_on,
    endReason: row.end_reason,
    createdAt: row.created_at,
  };
}

export function toClassSession(row: Row<'class_sessions'>): ClassSession {
  return {
    id: row.id,
    classId: row.class_id,
    quarterId: row.quarter_id,
    sessionDate: row.session_date,
    weekOrdinal: row.week_ordinal,
    offeringAmount: toNumber(row.offering_amount),
    lockedAt: row.locked_at,
    createdAt: row.created_at,
  };
}

export function toRegisterEntry(row: Row<'register_entries'>): RegisterEntry {
  return {
    id: row.id,
    classSessionId: row.class_session_id,
    studentId: row.student_id,
    attendance: row.attendance,
    participationScore: row.participation_score,
    classworkScore: row.classwork_score,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
    updatedAt: row.updated_at,
  };
}

export function toVisitor(row: Row<'visitors'>): Visitor {
  return {
    id: row.id,
    classId: row.class_id,
    schoolYearId: row.school_year_id,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    address: row.address,
    gender: row.gender,
    heardFrom: row.heard_from,
    invitedBy: row.invited_by,
    firstSeenOn: row.first_seen_on,
    convertedStudentId: row.converted_student_id,
    recordedBy: row.recorded_by,
    createdAt: row.created_at,
  };
}

export function toVisitorAttendance(row: Row<'visitor_attendance'>): VisitorAttendance {
  return {
    id: row.id,
    visitorId: row.visitor_id,
    classSessionId: row.class_session_id,
    attendance: row.attendance,
    participationScore: row.participation_score,
    classworkScore: row.classwork_score,
    recordedBy: row.recorded_by,
    recordedAt: row.recorded_at,
    updatedAt: row.updated_at,
  };
}

export function toPrepSession(row: Row<'prep_sessions'>): PrepSession {
  return {
    id: row.id,
    schoolYearId: row.school_year_id,
    quarterId: row.quarter_id,
    sessionDate: row.session_date,
    mode: row.mode,
    durationMinutes: row.duration_minutes,
    livekitRoom: row.livekit_room,
    startedAt: row.started_at,
    startedBy: row.started_by,
    endedAt: row.ended_at,
    createdAt: row.created_at,
  };
}

export function toPrepAttendance(row: Row<'prep_attendance'>): PrepAttendance {
  return {
    id: row.id,
    prepSessionId: row.prep_session_id,
    profileId: row.profile_id,
    status: row.status,
    minutesPresent: row.minutes_present,
    freeThursdayUsed: row.free_thursday_used,
    source: row.source,
    markedBy: row.marked_by,
    recordedAt: row.recorded_at,
  };
}

export function toPassRequest(row: Row<'pass_requests'>): PassRequest {
  return {
    id: row.id,
    prepSessionId: row.prep_session_id,
    profileId: row.profile_id,
    status: row.status,
    consumedAllowance: row.consumed_allowance,
    grantedBy: row.granted_by,
    requestedAt: row.requested_at,
  };
}

export function toSundayAttendance(row: Row<'sunday_attendance'>): SundayAttendance {
  return {
    id: row.id,
    schoolYearId: row.school_year_id,
    quarterId: row.quarter_id,
    profileId: row.profile_id,
    sessionDate: row.session_date,
    status: row.status,
    markedBy: row.marked_by,
    recordedAt: row.recorded_at,
  };
}

export function toAuditLogEntry(row: Row<'audit_log'>): AuditLogEntry {
  return {
    id: row.id,
    actorProfileId: row.actor_profile_id,
    action: row.action,
    entityTable: row.entity_table,
    entityId: row.entity_id,
    fieldName: row.field_name,
    oldValue: row.old_value,
    newValue: row.new_value,
    occurredAt: row.occurred_at,
  };
}

export function toInvitation(row: Row<'invitations'>): Invitation {
  return {
    id: row.id,
    profileId: row.profile_id,
    status: row.status,
    expiresAt: row.expires_at,
    claimedAt: row.claimed_at,
    createdAt: row.created_at,
  };
}

/** PostgREST returns `numeric` as a string to avoid float precision loss. */
function toNumber(value: string | number | null): number | null {
  if (value === null) return null;
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
