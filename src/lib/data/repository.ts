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
  Invitation,
  PassRequest,
  PrepAttendance,
  PrepSession,
  PrepSessionMode,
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

export interface StudentDetail {
  student: Student;
  /** Their current class's category, or their most recent one when they are not enrolled now. */
  category: Category | null;
  currentClass: Class | null;
  enrollments: Array<{ enrollment: Enrollment; className: string }>;
  /** The year `quarterTotals` covers: the one asked for, else their current or most recent year. */
  schoolYearId: Uuid | null;
  quarterTotals: Array<{ quarter: Quarter; totals: StudentScoreTotals }>;
  originVisitor: Visitor | null;
}

/** Fields the class workforce may correct. Scores and the student code are never included. */
export interface UpdateStudentInput {
  fullName?: string;
  gender?: Gender;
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

/** Visitor details the class workforce may correct before enrolment. */
export interface UpdateVisitorInput {
  fullName?: string;
  gender?: Gender | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  heardFrom?: string | null;
  invitedBy?: string | null;
}

/**
 * One Sunday of a class's own record. `present` folds late into present: punctuality stays on the
 * register and in scores, but the history reads as attended or not.
 */
export interface ClassSessionSummary {
  session: ClassSession;
  present: number;
  absent: number;
  visitors: number;
  averageScore: number;
  /**
   * Students enrolled on that Sunday who were never marked. Counted against the roster as it stood
   * on the day, so joining or leaving the class later never changes a past Sunday's standing.
   */
  unmarked: number;
}

/** One Sunday of a student's register history, editable by Super Admin from the profile. */
export interface StudentSessionEntry {
  session: ClassSession;
  className: string;
  /** The year the Sunday belongs to, so the profile can show one year at a time. */
  schoolYearId: Uuid;
  entry: RegisterEntry | null;
}

export interface RosterChange {
  id: Uuid;
  student: Student;
  action: 'added' | 'removed';
  reason: EnrollmentEndReason | null;
  occurredOn: DateOnly;
}

/** A workforce member with everything the roster shows in one row. */
export interface WorkforceRow {
  profile: Profile;
  assignment: ClassAssignment | null;
  className: string | null;
  /**
   * Holds the admin or Super Admin role, so the roster shows who can mark attendance without
   * opening each card. Free to include: the roles are already fetched to find the workforce.
   */
  isAdmin: boolean;
  standing: WorkerPrepStanding;
  prepAttendedCount: number;
  prepSessionCount: number;
  sundayAttendedCount: number;
  sundaySessionCount: number;
}

/** One administrative role held by one person, for the administrators screen. */
export interface AdministratorRow {
  profile: Profile;
  role: AppRole;
  grantedAt: string;
  /**
   * How many Super Admins exist in total, carried on every row.
   *
   * The screen needs it to decide whether a Super Admin row may be removed, and returning it here
   * saves a second count that could disagree with the list it is shown beside.
   */
  superAdminCount: number;
}

export interface WorkerDetail {
  profile: Profile;
  /** Their class this year, or null when unassigned. */
  classId: Uuid | null;
  className: string | null;
  position: ClassPosition | null;
  standing: WorkerPrepStanding;
  /** Thursdays held to date, each with this worker's record if one exists. */
  prep: Array<{ session: PrepSession; record: PrepAttendance | null }>;
  sundays: SundayAttendance[];
  /**
   * Sundays the school has held so far this year, which is the denominator for teaching attendance.
   * `sundays` alone only says what was recorded for this person, not what they could have attended.
   */
  sundaysHeld: number;
  assignmentHistory: Array<{ assignment: ClassAssignment; className: string; yearLabel: string }>;
  /**
   * Their most recent invitation, or null when none was ever issued — a Super Admin seeded by
   * script has none. Marked claimed on their first sign-in, so an unclaimed one means they have
   * never got in.
   */
  invitation: Invitation | null;
}

export interface UpdateProfileNameInput {
  fullName: string;
  /**
   * Lets letters greet them by their first name: it is the word taken out of the full name. Blank
   * clears it, and letters then use the full name. Their password is not affected.
   */
  surname: string | null;
}

export interface CreateWorkerInput {
  fullName: string;
  /**
   * The surname, which becomes their starting password.
   *
   * Given rather than inferred: taking the last word of the full name assumes given-name-first, and
   * names here are as often written the other way round. Omitted, the worker gets no password and
   * claims their account by invitation instead.
   */
  surname?: string | null;
  phone: string;
  email: string;
  gender?: Gender | null;
  isAlwaysRemote?: boolean;
  /** Assigns them to a class on creation. Omitted leaves them unassigned, which is valid. */
  classId?: Uuid | null;
  /** Ignored without a class. Defaults to teacher when a class is given. */
  position?: ClassPosition | null;
  /** Grants the admin role on creation, so they can mark workforce attendance. Defaults to no. */
  isAdmin?: boolean;
}

export interface WorkerImportOutcome {
  created: Profile[];
  /** Phone numbers already in use; nothing is written when this is non-empty. */
  duplicatePhones: string[];
  /** Email addresses already in use. Also blocking: the invitation is sent to it. */
  duplicateEmails: string[];
}

/** What the worker's own prep screen needs to decide whether they can attend online. */
export interface PrepRoomAccess {
  session: PrepSession;
  standing: WorkerPrepStanding;
  request: PassRequest | null;
  attendance: PrepAttendance | null;
  /** True when this worker may enter the audio room for this session. */
  canJoin: boolean;
}

/** Everything the Super Admin dashboard shows, gathered in one call. */
export interface AdminOverview {
  year: SchoolYear;
  quarter: Quarter | null;
  weekOrdinal: number | null;
  totalWeeks: number;
  registersDue: number;
  registersComplete: number;
  outstandingClasses: Array<{ classId: Uuid; className: string; unmarked: number }>;
  enrolmentByCategory: Array<{ category: Category; students: number }>;
  offeringThisWeek: number;
  offeringThisQuarter: number;
  prepLastSession: { session: PrepSession; present: number; absent: number } | null;
  pendingPassRequests: number;
  visitorsAwaitingConversion: number;
}

/**
 * One class's numbers for the live attendance page.
 *
 * Counts and the class name only: the page is open to everyone signed in, and a teacher may see how
 * many came to another class without seeing who.
 */
export interface LiveClassCount {
  classId: Uuid;
  className: string;
  categoryName: string;
  /** Students on the roll that Sunday. */
  enrolled: number;
  /** Students with any mark, so a class not yet started can be told from one where nobody came. */
  marked: number;
  /** Students marked present or late. */
  attended: number;
  /** Visitors who came. */
  visitors: number;
}

/** What a live subscription reports back to the screen holding it. */
export interface LiveAttendanceHandlers {
  /** A mark for the watched Sunday was saved, changed or removed, in any class. */
  onChange: () => void;
  /** Whether the socket is currently joined; false while it connects or after it drops. */
  onConnectionChange: (isLive: boolean) => void;
}

/** One member of a class's workforce, with how they were marked on a given Sunday. */
export interface SundayWorkforceMark {
  profileId: Uuid;
  fullName: string;
  position: ClassPosition;
  /** Null when nobody marked them that Sunday, which is not the same as absent. */
  status: AttendanceStatus | null;
}

/**
 * Everything one class did on one Sunday, for the dashboard's Sunday report.
 *
 * Names are carried alongside the counts: the count of absentees is what an administrator reads at
 * a glance, but a name is what they follow up.
 */
export interface ClassSundayActivity {
  classId: Uuid;
  className: string;
  category: Category;
  /** False when the class has no session on this Sunday, so there was no register to take. */
  hasSession: boolean;
  /** Students on the roll that Sunday, counted against the roster as it stood on the day. */
  enrolled: number;
  onTimeCount: number;
  lateNames: string[];
  absentNames: string[];
  /** Students on the roll that day with no mark at all. */
  unmarkedNames: string[];
  /** Visitors who came; a visitor marked absent did not attend and is left out. */
  visitors: Array<{ fullName: string; isFirstVisit: boolean }>;
  /** Mean session score over the students marked, or null when nobody was. */
  averageScore: number | null;
  offeringAmount: number | null;
  workforce: SundayWorkforceMark[];
}

/** A student ready to be dealt into next year's classes. */
export interface ReshuffleCandidateRow {
  studentId: Uuid;
  fullName: string;
  gender: Gender;
  attendedCount: number;
  previousClassId: Uuid | null;
  previousClassName: string | null;
}

/*
 * No AuditRow or AuditQuery: the log has no screen for now. Database triggers still record every
 * score change (0004_audit_triggers.sql), so the trail is intact and only the reader was removed.
 */

/** A class register laid out as a grid: students down, Sundays across. */
export interface RegisterGrid {
  sessions: ClassSession[];
  rows: Array<{
    student: Student;
    entries: Array<{ sessionId: Uuid; entry: RegisterEntry | null }>;
    total: number;
    recorded: number;
  }>;
  sessionTotals: Array<{ sessionId: Uuid; present: number; absent: number; average: number }>;
}

/** A student ranked within their class or category, for prize decisions. */
export interface ScoreRanking {
  rank: number;
  student: Student;
  className: string;
  sessionsRecorded: number;
  totalScore: number;
  averageScore: number;
  /** True when this student shares a rank with another, so ties are shown as ties. */
  isTied: boolean;
}

export interface OfferingSummaryRow {
  className: string;
  categoryName: string;
  sundays: number;
  total: number;
}

/**
 * One class's visitors for a quarter, for judging where guests arrive and where they stay.
 *
 * `received` and `enrolled` answer different questions and are both reported: a class may draw many
 * guests and convert none, which is invisible if only one figure is shown.
 */
export interface VisitorByClassRow {
  classId: Uuid;
  className: string;
  categoryName: string;
  quarterId: Uuid;
  quarterLabel: string;
  /** Guests who attended at least once, counted once each however many Sundays they came. */
  received: number;
  /** Of those, how many became students. */
  enrolled: number;
  /** Guests who have reached the conversion threshold but are still visitors. */
  awaitingConversion: number;
}

/** One quarter of a year at a glance, for the year-by-year report. */
export interface QuarterReportRow {
  quarter: Quarter;
  sundaysHeld: number;
  /**
   * People who visited during the quarter, counted once each however many Sundays they came, so
   * this reads as "we had 14 guests" rather than as footfall.
   */
  visitorsPresent: number;
  /**
   * Students enrolled at any point in the quarter, whether or not they are still on a roster. Always
   * `studentsRegistered` plus `visitorsEnrolled`.
   */
  studentsEnrolled: number;
  /** Of those, the ones registered as students outright. */
  studentsRegistered: number;
  /** Of those, the ones who first came as visitors and were then enrolled. */
  visitorsEnrolled: number;
  /**
   * Students with more than `ABSENCE_CONCERN_THRESHOLD` recorded absences. An unmarked Sunday is
   * the class's omission rather than the student's absence, so it is not counted against them.
   */
  studentsFrequentlyAbsent: number;
}

/** A student who missed enough Sundays in one quarter to be worth following up. */
export interface FrequentAbsenceRow {
  student: Student;
  className: string;
  absences: number;
  /** Sundays their class held while they were enrolled, so the count has a denominator. */
  sundaysHeld: number;
}

/** One workforce member's attendance across both duties, for the workforce report. */
export interface WorkforceReportRow {
  profile: Profile;
  className: string | null;
  /** Thursday preparatory class. */
  prepHeld: number;
  prepAttended: number;
  /** Sunday teaching. */
  sundaysHeld: number;
  sundaysAttended: number;
  /** True when exempt from the free-Thursday allowance, whose prep figures read differently. */
  isAlwaysRemote: boolean;
}

export interface InvitationRow {
  invitation: Invitation;
  profile: Profile;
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

/**
 * Someone already holding a phone or email being entered for a new person.
 *
 * A warning rather than a refusal: siblings share a guardian's number and a married couple may
 * share an address, so a match is a question worth asking, not an error.
 */
/**
 * An enrolled student already holding a name, when one exists.
 *
 * Separate from `ContactMatch` because the consequence differs: a repeated phone is a question, and
 * a repeated name among enrolled students is a refusal. Keeping them apart stops a warning and a
 * block being rendered by the same code and confused for one another.
 */
export interface NameMatch {
  studentId: Uuid;
  fullName: string;
  className: string;
}

export interface ContactMatch {
  kind: 'student' | 'visitor';
  id: Uuid;
  fullName: string;
  /** Which field collided, so the warning can name it. */
  field: 'phone' | 'email';
  /** Their class, when they have one, so the reader can tell people apart. */
  className: string | null;
}

export interface SessionUser {
  profile: Profile;
  roles: AppRole[];
  assignment: ClassAssignment | null;
}

/**
 * Everything the app shell needs, resolved in one round trip.
 *
 * Grouped into a single result rather than exposed as separate reads because every one of them was
 * on the critical path of every page load, chained behind the one before it.
 */
export interface SessionBootstrap {
  user: SessionUser;
  year: SchoolYear | null;
  quarter: Quarter | null;
  /** The signed-in worker's own class, when they have one. `assignments` is not populated. */
  assignedClass: ClassWithContext | null;
}

export interface CreateSchoolYearInput {
  label: string;
  /** First Sunday of the year; the whole calendar is generated from it. */
  firstSunday: DateOnly;
  /** Lessons in each quarter, in order. Each adds a closing revision Sunday on top. */
  lessonCounts: readonly (12 | 13)[];
  freeThursdayAllowance: number;
  weeklyGrantAllowance: number;
}

export interface QuarterUsage {
  quarter: Quarter;
  /** Distinct Sundays in this quarter carrying a register entry or an offering. */
  recordedSessions: number;
}

export interface CreateClassInput {
  categoryId: Uuid;
  name: string;
  /** DECISIONS.md puts a class at roughly 10–15 students; the default follows the seeded classes. */
  capacity?: number;
}

/** The two things about a class the Super Admin may change. Omitted fields are left as they are. */
export interface UpdateClassInput {
  name?: string;
  capacity?: number;
}

/** One year in a class's life, for moving between the years it ran. */
export interface ClassYearLink {
  classId: Uuid;
  /** As it was named that year: a rename applies from the year it was made. */
  className: string;
  schoolYear: SchoolYear;
  isArchived: boolean;
}

/** A class archived and not run since, with the year it stopped in. */
export interface ArchivedClassRow {
  class: Class;
  category: Category;
  schoolYear: SchoolYear;
}

/** One enrolment in a class, past or present, for reading back the year it ran. */
export interface ClassStudentRow {
  student: Student;
  enrollment: Enrollment;
}

export interface ActivatedYear {
  year: SchoolYear;
  /** Classes copied from the outgoing year. Archived ones are not among them. */
  carriedClasses: number;
}

export interface CommitReshuffleInput {
  schoolYearId: Uuid;
  categoryId: Uuid;
  /** Where each student lands. Classes are created if the plan needs more than the year has. */
  placements: ReadonlyArray<{ studentId: Uuid; className: string }>;
}

export interface Repository {
  getSessionUser(): Promise<SessionUser | null>;

  /** The shell's whole context in one call. Preferred over the reads it composes. */
  getSessionBootstrap(today: DateOnly): Promise<SessionBootstrap | null>;

  getActiveSchoolYear(): Promise<SchoolYear | null>;
  listSchoolYears(): Promise<SchoolYear[]>;
  getAdminOverview(today: DateOnly): Promise<AdminOverview | null>;
  /** Every class's register, visitors, offering and workforce for one Sunday of the year. */
  getSundayActivity(schoolYearId: Uuid, sundayDate: DateOnly): Promise<ClassSundayActivity[]>;
  /** Per-class counts for one Sunday, readable by anyone signed in. */
  getLiveAttendance(sundayDate: DateOnly): Promise<LiveClassCount[]>;
  /**
   * Listens for marks on one Sunday over the realtime socket. It says only that something changed;
   * the caller reads the counts again. Returns the function that stops listening.
   */
  watchLiveAttendance(sundayDate: DateOnly, handlers: LiveAttendanceHandlers): () => void;
  updateYearAllowances(
    schoolYearId: Uuid,
    freeThursdayAllowance: number,
    weeklyGrantAllowance: number,
  ): Promise<SchoolYear>;
  /** Creates the next year as a draft, with its quarters and the Sunday and Thursday calendar. */
  createSchoolYear(input: CreateSchoolYearInput): Promise<SchoolYear>;
  /** Quarters with the recorded-Sunday count that decides whether each may still be reshaped. */
  listQuarterUsage(schoolYearId: Uuid): Promise<QuarterUsage[]>;
  /**
   * Changes how many lessons each quarter holds and rewrites the calendar from there.
   *
   * `firstSunday` corrects the date the year begins, moving every quarter with it. Omitted, the
   * year keeps the start date it has and only the lesson counts are applied.
   *
   * Refused for any quarter whose Sundays already carry marks or an offering: moving those would
   * leave records on a date the class no longer meets. `discardRecords` overrides that refusal and
   * throws those records away — for correcting a year set up on the wrong date, where the few marks
   * already entered describe Sundays that will no longer exist.
   */
  setQuarterLessonCounts(
    schoolYearId: Uuid,
    counts: ReadonlyArray<{ quarterId: Uuid; lessonCount: 12 | 13 }>,
    firstSunday?: DateOnly,
    discardRecords?: boolean,
  ): Promise<{ movedQuarters: number; sundaysRebuilt: number; recordsDiscarded: number }>;
  /** Renames the year. The label is a display name, so it carries no other consequence. */
  renameSchoolYear(schoolYearId: Uuid, label: string): Promise<SchoolYear>;
  /**
   * Closes the active year and activates the draft, ending every open enrolment and carrying every
   * class that is not archived into the new year. Workforce are not carried.
   */
  activateSchoolYear(schoolYearId: Uuid): Promise<ActivatedYear>;
  /**
   * Students to deal into this year's classes in one category: those enrolled in them now, and those
   * who finished last year in the category and have not been placed since.
   */
  listReshuffleCandidates(categoryId: Uuid, schoolYearId: Uuid): Promise<ReshuffleCandidateRow[]>;
  /** Ends each student's current enrolment and opens the one the plan assigns them. */
  commitReshuffle(input: CommitReshuffleInput): Promise<{ moved: number }>;
  /**
   * Opens a class in a category for the active year, with the year's Sundays already on its
   * calendar so its register works from the first week.
   */
  createClass(input: CreateClassInput): Promise<Class>;
  /** Renames a class or changes its capacity. This year's classes only: past years are a record. */
  updateClass(classId: Uuid, input: UpdateClassInput): Promise<Class>;
  /**
   * Archives a class, or brings one back. Archiving is refused while students are enrolled.
   *
   * Unarchiving a class archived in an earlier year opens it again in the active year, linked to the
   * old one. Returns the class as it now stands in the active year.
   */
  setClassArchived(classId: Uuid, isArchived: boolean): Promise<Class>;
  /** Classes archived and not run since, from any year, so they can be found and brought back. */
  listArchivedClasses(): Promise<ArchivedClassRow[]>;
  /** Every year a class ran, oldest first, followed through the carry-over link. */
  listClassYears(classId: Uuid): Promise<ClassYearLink[]>;
  /** Everyone ever enrolled in a class, including those who have since left it. */
  listClassStudents(classId: Uuid): Promise<ClassStudentRow[]>;

  /**
   * Students down, Sundays across, for one class and quarter. Lists everyone enrolled at any point
   * in the quarter, so a past quarter still shows who was there.
   */
  getRegisterGrid(classId: Uuid, quarterId: Uuid, today: DateOnly): Promise<RegisterGrid>;
  /**
   * Students ranked by total score within a class, a category or the whole school, over one school
   * year: `schoolYearId` when given, else the class's own year, else the active one.
   */
  listScoreRankings(
    scope: { schoolYearId?: Uuid; classId?: Uuid; categoryId?: Uuid },
    quarterId?: Uuid,
  ): Promise<ScoreRanking[]>;
  listOfferingSummary(schoolYearId: Uuid, quarterId?: Uuid): Promise<OfferingSummaryRow[]>;
  /**
   * Visitors per class per quarter: how many each class received, and how many it converted.
   *
   * One row per class per quarter in which that class saw a guest. Classes with no visitors in a
   * quarter are omitted rather than listed as zero, so the table shows where guests actually went.
   */
  listVisitorsByClass(schoolYearId: Uuid, quarterId?: Uuid): Promise<VisitorByClassRow[]>;
  /** Every quarter of a year with its visitor, enrolment and absence figures. */
  listQuarterReport(schoolYearId: Uuid): Promise<QuarterReportRow[]>;
  /** The students behind a quarter's absence figure, so the number can be acted on. */
  listFrequentAbsences(schoolYearId: Uuid, quarterId?: Uuid): Promise<FrequentAbsenceRow[]>;
  /** Prep and Sunday attendance per workforce member, for the whole year or one quarter. */
  listWorkforceReport(schoolYearId: Uuid, quarterId?: Uuid): Promise<WorkforceReportRow[]>;
  listQuarters(schoolYearId: Uuid): Promise<Quarter[]>;
  getCurrentQuarter(schoolYearId: Uuid, on: DateOnly): Promise<Quarter | null>;

  listCategories(): Promise<Category[]>;
  /** A year's classes. Archived ones are left out unless asked for. */
  listClasses(
    schoolYearId: Uuid,
    categoryId?: Uuid,
    options?: { includeArchived?: boolean },
  ): Promise<ClassWithContext[]>;
  getClass(classId: Uuid): Promise<ClassWithContext | null>;

  listQuarterSessions(classId: Uuid, quarterId: Uuid): Promise<ClassSession[]>;
  getClassSession(classSessionId: Uuid): Promise<ClassSession | null>;
  getSessionForDate(classId: Uuid, on: DateOnly): Promise<ClassSession | null>;
  /**
   * `classId` is the session's class, when the caller already holds it. The roster is read by class,
   * so without it the session is fetched first only to learn which class that is.
   */
  getRoster(classSessionId: Uuid, classId?: Uuid): Promise<RosterRow[]>;
  getClassSummary(classSessionId: Uuid): Promise<ClassSummary>;

  saveRegisterEntry(input: SaveRegisterEntryInput): Promise<RegisterEntry>;
  saveSessionOffering(classSessionId: Uuid, amount: number | null): Promise<ClassSession>;

  /**
   * Visitors on this session's register, whether or not they have been marked yet.
   *
   * `session` is its class and date, when the caller already holds them; without it the session is
   * fetched first to learn them.
   */
  listSessionVisitors(
    classSessionId: Uuid,
    session?: Pick<ClassSession, 'classId' | 'sessionDate'>,
  ): Promise<VisitorRosterRow[]>;
  addVisitor(input: CreateVisitorInput): Promise<Visitor>;
  updateVisitor(visitorId: Uuid, input: UpdateVisitorInput): Promise<Visitor>;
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
  /**
   * Moves a student from their class into another this year. The class they leave keeps their
   * marks; how a class is emptied before it can be archived.
   */
  moveStudent(studentId: Uuid, toClassId: Uuid): Promise<Enrollment>;

  /**
   * Students and visitors already holding either contact detail, so a duplicate can be questioned
   * before it is created. Empty strings and nulls match nobody.
   */
  /**
   * The enrolled student already holding this name, or null.
   *
   * Checked across every class, not just the caller's: a teacher cannot see Adults B, so without
   * this the answer would be "nobody" for someone plainly enrolled. A match blocks the save — the
   * database refuses it too, so this exists to explain rather than to enforce.
   */
  findNameMatch(fullName: string, excludeStudentId?: Uuid): Promise<NameMatch | null>;
  findContactMatches(input: {
    phone?: string | null;
    email?: string | null;
    excludeStudentId?: Uuid;
    excludeVisitorId?: Uuid;
  }): Promise<ContactMatch[]>;
  listStudents(query: StudentQuery): Promise<Paginated<Student>>;
  getStudent(studentId: Uuid): Promise<Student | null>;
  /** `schoolYearId` chooses the year the quarter totals cover; omitted, their current or latest. */
  getStudentDetail(studentId: Uuid, schoolYearId?: Uuid): Promise<StudentDetail | null>;
  listStudentSessions(studentId: Uuid, today: DateOnly): Promise<StudentSessionEntry[]>;
  createStudent(input: CreateStudentInput, classId: Uuid): Promise<Student>;
  updateStudent(studentId: Uuid, input: UpdateStudentInput): Promise<Student>;
  /**
   * Marks a student inactive and ends any open enrolment, keeping every register and score. This is
   * the right answer for someone who has left: their marks still count toward past prizes.
   */
  archiveStudent(studentId: Uuid, isActive: boolean): Promise<Student>;
  /**
   * Erases a student and everything referencing them. Refused when any register entry exists, so a
   * mis-entry can be tidied away but a real student's marks can never be destroyed by a misclick.
   */
  deleteStudent(studentId: Uuid): Promise<void>;
  /** How many register entries a student has, which decides whether deleting is offered at all. */
  countStudentRecords(studentId: Uuid): Promise<number>;
  /** Recorded Sundays only, most recent first: no future weeks and no untouched registers. */
  listClassSessionSummaries(
    classId: Uuid,
    quarterId: Uuid,
    today: DateOnly,
  ): Promise<ClassSessionSummary[]>;
  listEnrollments(studentId: Uuid): Promise<Enrollment[]>;
  /** Open enrolments for many students in one query, keyed by student id. */
  listOpenEnrollments(studentIds: readonly Uuid[]): Promise<Map<Uuid, Enrollment>>;
  enrollStudent(studentId: Uuid, classId: Uuid): Promise<Enrollment>;
  endEnrollment(enrollmentId: Uuid, reason: EnrollmentEndReason): Promise<Enrollment>;
  getStudentTotals(studentId: Uuid, quarterId?: Uuid): Promise<StudentScoreTotals>;
  /**
   * Sundays attended — present or late — by many students in one query, keyed by student id. A
   * student with none is missing from the map.
   */
  countAttendedSundays(studentIds: readonly Uuid[]): Promise<Map<Uuid, number>>;

  listWorkforce(
    schoolYearId: Uuid,
  ): Promise<Array<{ profile: Profile; assignment: ClassAssignment | null }>>;
  getProfile(profileId: Uuid): Promise<Profile | null>;
  /**
   * Corrects someone's name. Anyone may correct their own; a Super Admin may correct anyone's. The
   * database holds a self-edit to these two fields (migration 0032).
   */
  updateProfileName(profileId: Uuid, input: UpdateProfileNameInput): Promise<Profile>;
  /** Assigns or reassigns a worker for the active year. One class per person per year. */
  assignToClass(profileId: Uuid, classId: Uuid, position: ClassPosition): Promise<ClassAssignment>;
  /** Leaves them unassigned for the active year. Past years and attendance are untouched. */
  unassignFromClass(profileId: Uuid): Promise<void>;
  /** Every role a worker holds, so the screen can show and change them. */
  listProfileRoles(profileId: Uuid): Promise<AppRole[]>;
  /** Everyone holding `super_admin` or `admin`, one row per person per role. */
  listAdministrators(): Promise<AdministratorRow[]>;
  /**
   * Takes an administrative role away.
   *
   * Refuses the last `super_admin`: granting that role has no screen, so an app without one cannot
   * get another back without a database session.
   */
  removeAdminRole(profileId: Uuid, role: AppRole): Promise<AppRole[]>;
  /**
   * Grants or revokes the `admin` role, which permits marking workforce attendance and nothing
   * else. Super Admin is never granted here — that is a deliberate act at the database.
   */
  setAdminRole(profileId: Uuid, isAdmin: boolean): Promise<AppRole[]>;
  /** Who is assigned to a class this year. */
  listClassWorkforce(
    classId: Uuid,
  ): Promise<Array<{ assignment: ClassAssignment; profile: Profile }>>;
  listWorkforceRows(schoolYearId: Uuid): Promise<WorkforceRow[]>;
  getWorkerDetail(profileId: Uuid, schoolYearId: Uuid): Promise<WorkerDetail | null>;
  setAlwaysRemote(profileId: Uuid, isAlwaysRemote: boolean): Promise<Profile>;
  /** All-or-nothing: a phone already in use rejects the whole file, since phone is the login. */
  importWorkers(rows: readonly CreateWorkerInput[]): Promise<WorkerImportOutcome>;
  listInvitations(): Promise<InvitationRow[]>;
  resendInvitation(invitationId: Uuid): Promise<Invitation>;

  listPrepSessions(schoolYearId: Uuid): Promise<PrepSession[]>;
  getPrepSession(prepSessionId: Uuid): Promise<PrepSession | null>;
  /**
   * Opens the session so the workforce can see the class is under way. Super Admin only, enforced
   * by the write policy on `prep_sessions`.
   */
  startPrepSession(prepSessionId: Uuid): Promise<PrepSession>;
  /** Closes it. Attendance already recorded is untouched — this only changes what the room shows. */
  endPrepSession(prepSessionId: Uuid): Promise<PrepSession>;
  /**
   * Makes an upcoming class online for the whole workforce (`combined`), or puts it back in person.
   * Online for everyone costs nobody a free Thursday. Super Admin only, by the write policy.
   */
  setPrepSessionMode(
    prepSessionId: Uuid,
    mode: Extract<PrepSessionMode, 'physical' | 'combined'>,
  ): Promise<PrepSession>;
  /** Adds an online class for the whole workforce on any day but a Sunday. Super Admin only. */
  addPrepSession(schoolYearId: Uuid, on: DateOnly): Promise<PrepSession>;
  /** Takes an upcoming class off the calendar, before it has begun. Super Admin only. */
  removePrepSession(prepSessionId: Uuid): Promise<void>;
  listPrepAttendance(prepSessionId: Uuid): Promise<PrepAttendance[]>;
  /**
   * The Thursday on a date, with its attendance and its passes, in one query. Null when the year has
   * no session that day.
   */
  getPrepDay(
    schoolYearId: Uuid,
    on: DateOnly,
  ): Promise<{ session: PrepSession; attendance: PrepAttendance[]; passes: PassRequest[] } | null>;
  markPrepAttendance(
    prepSessionId: Uuid,
    profileId: Uuid,
    status: AttendanceStatus,
  ): Promise<PrepAttendance>;
  getPrepStanding(profileId: Uuid, schoolYearId: Uuid): Promise<WorkerPrepStanding>;

  listPassRequests(prepSessionId: Uuid): Promise<PassRequest[]>;
  getNextPrepSession(schoolYearId: Uuid, today: DateOnly): Promise<PrepSession | null>;
  getPrepRoomAccess(profileId: Uuid, prepSessionId: Uuid): Promise<PrepRoomAccess | null>;
  /**
   * Asks to attend this Thursday online. Created as `requested`: it reserves nothing and grants no
   * room access until a Super Admin approves it.
   */
  requestOnlineThursday(prepSessionId: Uuid, profileId: Uuid): Promise<PassRequest>;
  /** Withdraws a request that has not been decided, so a worker who changes their mind may. */
  releaseOnlineThursday(prepSessionId: Uuid, profileId: Uuid): Promise<void>;
  /**
   * Approves a request. Decides on the way whether it spends the worker's own allowance or opens an
   * extra, which is what the per-administrator cap counts.
   */
  approvePassRequest(requestId: Uuid, approvedBy: Uuid): Promise<PassRequest>;
  /** Declines a request, removing it so the worker may ask again after a conversation. */
  declinePassRequest(requestId: Uuid): Promise<void>;
  /**
   * Requests awaiting a decision for one Thursday, with each worker's remaining allowance.
   *
   * `schoolYearId` is that Thursday's year, when the caller already holds it: the allowances are
   * then read alongside the requests instead of after them.
   */
  listPendingPassRequests(
    prepSessionId: Uuid,
    schoolYearId?: Uuid,
  ): Promise<Array<{ request: PassRequest; profile: Profile; remaining: number }>>;
  /** Just the count, for the sidebar badge: the queue itself is only loaded on its own screen. */
  countPendingPassRequests(schoolYearId: Uuid, on: DateOnly): Promise<number>;
  /** Opens a Thursday for someone who has used all of their own. Capped per administrator. */
  grantExtraPass(prepSessionId: Uuid, profileId: Uuid, grantedBy: Uuid): Promise<PassRequest>;
  /** Grants issued for this session by one administrator, against their own weekly cap. */
  countAdminGrants(prepSessionId: Uuid, grantedBy: Uuid): Promise<number>;
  /** Every grant for this session, whoever issued it, for the admin's overview. */
  countWeeklyGrants(prepSessionId: Uuid): Promise<number>;

  listSundayAttendance(schoolYearId: Uuid, on: DateOnly): Promise<SundayAttendance[]>;
  markSundayAttendance(
    schoolYearId: Uuid,
    profileId: Uuid,
    on: DateOnly,
    status: AttendanceStatus,
  ): Promise<SundayAttendance>;
}
