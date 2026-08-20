import type {
  AppRole,
  AttendanceStatus,
  Category,
  CategoryCode,
  Class,
  ClassAssignment,
  ClassPosition,
  ClassSession,
  DateOnly,
  Enrollment,
  EnrollmentEndReason,
  Gender,
  PassRequest,
  PrepAttendance,
  PrepSession,
  Profile,
  Quarter,
  RegisterEntry,
  SchoolYear,
  Student,
  SundayAttendance,
  Uuid,
  Visitor,
  VisitorAttendance,
} from './types';

/** A student together with the register entry for the session being viewed. */
export interface RosterRow {
  student: Student;
  enrollment: Enrollment;
  entry: RegisterEntry | null;
}

export interface ClassSummary {
  present: number;
  late: number;
  absent: number;
  unrecorded: number;
  averageScore: number;
  offeringAmount: number | null;
}

export interface ClassWithContext {
  class: Class;
  category: Category;
  assignments: Array<{ assignment: ClassAssignment; profile: Profile }>;
  enrolledCount: number;
}

export interface StudentScoreTotals {
  studentId: Uuid;
  sessionsRecorded: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  totalScore: number;
  maxPossibleScore: number;
}

/** A visitor with their attendance history, so the conversion threshold can be judged per person. */
export interface VisitorRecord {
  visitor: Visitor;
  /** Sundays actually attended: present or late. Absences do not count toward conversion. */
  attendedCount: number;
  sessionsMarked: number;
  isConvertible: boolean;
}

/** A visitor on one session's register, alongside the enrolled roster. */
export interface VisitorRosterRow {
  visitor: Visitor;
  attendance: VisitorAttendance | null;
  attendedCount: number;
  isConvertible: boolean;
}

export interface SaveVisitorAttendanceInput {
  visitorId: Uuid;
  classSessionId: Uuid;
  attendance: AttendanceStatus;
  participationScore: number;
  classworkScore: number;
}

export interface QuarterClassSummary {
  sessionsRecorded: number;
  sessionsTotal: number;
  averageAttendanceRate: number;
  averageScore: number;
  currentSession: ClassSession | null;
  currentSessionRecorded: number;
}

export interface ImportCandidate {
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

export interface ImportOutcome {
  created: Student[];
  /** Rows whose class could not be resolved; nothing is written when this is non-empty. */
  unresolvedClasses: string[];
}

export interface StudentDetail {
  student: Student;
  category: Category | null;
  currentClass: Class | null;
  enrollments: Array<{ enrollment: Enrollment; className: string }>;
  quarterTotals: Array<{ quarter: Quarter; totals: StudentScoreTotals }>;
  originVisitor: Visitor | null;
}

/** One Sunday of a student's register history, editable by Super Admin from the profile. */
export interface StudentSessionEntry {
  session: ClassSession;
  className: string;
  entry: RegisterEntry | null;
}

export interface RosterChange {
  id: Uuid;
  student: Student;
  action: 'added' | 'removed';
  reason: EnrollmentEndReason | null;
  occurredOn: DateOnly;
}

export interface WorkerPrepStanding {
  profileId: Uuid;
  allowance: number;
  used: number;
  remaining: number;
  isExempt: boolean;
}

export interface SaveRegisterEntryInput {
  classSessionId: Uuid;
  studentId: Uuid;
  attendance: AttendanceStatus;
  participationScore: number;
  classworkScore: number;
}

export interface CreateVisitorInput {
  classId: Uuid;
  /** The session they were first seen on; their first attendance row is created from it. */
  classSessionId: Uuid;
  fullName: string;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  gender?: Gender | null;
  heardFrom?: string | null;
  invitedBy?: string | null;
}

export interface CreateStudentInput {
  fullName: string;
  gender: Gender;
  categoryCode: CategoryCode;
  dobDay?: number | null;
  dobMonth?: number | null;
  dobYear?: number | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  occupation?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
}

export interface StudentQuery {
  categoryId?: Uuid;
  classId?: Uuid;
  search?: string;
  includeInactive?: boolean;
  limit?: number;
  offset?: number;
}

export interface Paginated<T> {
  rows: T[];
  total: number;
}

export interface SessionUser {
  profile: Profile;
  roles: AppRole[];
  assignment: ClassAssignment | null;
}

export interface Repository {
  getSessionUser(): Promise<SessionUser | null>;

  getActiveSchoolYear(): Promise<SchoolYear | null>;
  listSchoolYears(): Promise<SchoolYear[]>;
  listQuarters(schoolYearId: Uuid): Promise<Quarter[]>;
  getCurrentQuarter(schoolYearId: Uuid, on: DateOnly): Promise<Quarter | null>;

  listCategories(): Promise<Category[]>;
  listClasses(schoolYearId: Uuid, categoryId?: Uuid): Promise<ClassWithContext[]>;
  getClass(classId: Uuid): Promise<ClassWithContext | null>;

  listQuarterSessions(classId: Uuid, quarterId: Uuid): Promise<ClassSession[]>;
  getClassSession(classSessionId: Uuid): Promise<ClassSession | null>;
  getSessionForDate(classId: Uuid, on: DateOnly): Promise<ClassSession | null>;
  getRoster(classSessionId: Uuid): Promise<RosterRow[]>;
  getClassSummary(classSessionId: Uuid): Promise<ClassSummary>;

  saveRegisterEntry(input: SaveRegisterEntryInput): Promise<RegisterEntry>;
  saveSessionOffering(classSessionId: Uuid, amount: number | null): Promise<ClassSession>;

  /** Visitors on this session's register, whether or not they have been marked yet. */
  listSessionVisitors(classSessionId: Uuid): Promise<VisitorRosterRow[]>;
  addVisitor(input: CreateVisitorInput): Promise<Visitor>;
  saveVisitorAttendance(input: SaveVisitorAttendanceInput): Promise<VisitorAttendance>;
  convertVisitorToStudent(visitorId: Uuid, classId: Uuid): Promise<Student>;
  /** Every visitor for a class this year, with how many Sundays they have attended. */
  listClassVisitors(classId: Uuid): Promise<VisitorRecord[]>;

  getQuarterClassSummary(
    classId: Uuid,
    quarterId: Uuid,
    today: DateOnly,
  ): Promise<QuarterClassSummary>;
  listRosterChanges(classId: Uuid): Promise<RosterChange[]>;
  removeFromClass(studentId: Uuid, classId: Uuid, reason: EnrollmentEndReason): Promise<Enrollment>;

  listStudents(query: StudentQuery): Promise<Paginated<Student>>;
  getStudent(studentId: Uuid): Promise<Student | null>;
  getStudentDetail(studentId: Uuid): Promise<StudentDetail | null>;
  listStudentSessions(studentId: Uuid, today: DateOnly): Promise<StudentSessionEntry[]>;
  /** All-or-nothing: resolves every class first and writes nothing if any is unknown. */
  importStudents(rows: readonly ImportCandidate[]): Promise<ImportOutcome>;
  listExistingForDuplicateCheck(): Promise<
    Array<{
      fullName: string;
      categoryCode: CategoryCode;
      dobDay: number | null;
      dobMonth: number | null;
    }>
  >;
  createStudent(input: CreateStudentInput, classId: Uuid): Promise<Student>;
  listEnrollments(studentId: Uuid): Promise<Enrollment[]>;
  enrollStudent(studentId: Uuid, classId: Uuid): Promise<Enrollment>;
  endEnrollment(enrollmentId: Uuid, reason: EnrollmentEndReason): Promise<Enrollment>;
  getStudentTotals(studentId: Uuid, quarterId?: Uuid): Promise<StudentScoreTotals>;

  listWorkforce(
    schoolYearId: Uuid,
  ): Promise<Array<{ profile: Profile; assignment: ClassAssignment | null }>>;
  getProfile(profileId: Uuid): Promise<Profile | null>;
  assignToClass(profileId: Uuid, classId: Uuid, position: ClassPosition): Promise<ClassAssignment>;

  listPrepSessions(schoolYearId: Uuid): Promise<PrepSession[]>;
  getPrepSession(prepSessionId: Uuid): Promise<PrepSession | null>;
  listPrepAttendance(prepSessionId: Uuid): Promise<PrepAttendance[]>;
  markPrepAttendance(
    prepSessionId: Uuid,
    profileId: Uuid,
    status: AttendanceStatus,
  ): Promise<PrepAttendance>;
  getPrepStanding(profileId: Uuid, schoolYearId: Uuid): Promise<WorkerPrepStanding>;

  listPassRequests(prepSessionId: Uuid): Promise<PassRequest[]>;
  requestFreeThursday(prepSessionId: Uuid, profileId: Uuid): Promise<PassRequest>;
  grantExtraPass(prepSessionId: Uuid, profileId: Uuid, grantedBy: Uuid): Promise<PassRequest>;
  countWeeklyGrants(prepSessionId: Uuid): Promise<number>;

  listSundayAttendance(schoolYearId: Uuid, on: DateOnly): Promise<SundayAttendance[]>;
  markSundayAttendance(
    schoolYearId: Uuid,
    profileId: Uuid,
    on: DateOnly,
    status: AttendanceStatus,
  ): Promise<SundayAttendance>;
}
