import {
  MAX_CLASSWORK,
  MAX_PARTICIPATION,
  MAX_SESSION_SCORE,
  sessionScore,
} from '@/lib/domain/scoring';
import { studentCode } from '@/lib/domain/studentCode';
import type {
  AttendanceStatus,
  Category,
  CategoryCode,
  ClassAssignment,
  ClassPosition,
  ClassSession,
  DateOnly,
  Enrollment,
  EnrollmentEndReason,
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
} from '@/lib/data/types';
import type {
  ClassSummary,
  ClassWithContext,
  ImportCandidate,
  ImportOutcome,
  QuarterClassSummary,
  RosterChange,
  StudentDetail,
  StudentSessionEntry,
  SaveVisitorAttendanceInput,
  VisitorRecord,
  VisitorRosterRow,
  CreateStudentInput,
  CreateVisitorInput,
  Paginated,
  Repository,
  RosterRow,
  SaveRegisterEntryInput,
  SessionUser,
  StudentQuery,
  StudentScoreTotals,
  WorkerPrepStanding,
} from '@/lib/data/repository';
import { buildDataset, type Dataset } from './fixtures';

const DEFAULT_LATENCY_MS = 120;

/** DECISIONS.md: the conversion call to action appears on a visitor's third visit. */
export const CONVERSION_THRESHOLD = 3;

export interface MockOptions {
  latencyMs?: number;
  /** When set, every call rejects — used to exercise error states. */
  failAll?: boolean;
  /** When set, reads succeed but writes reject, so retry paths are reachable on a loaded screen. */
  failWrites?: boolean;
  /** Profile the session resolves to. Defaults to the Super Admin. */
  actingProfileId?: Uuid;
}

export class MockRepository implements Repository {
  private readonly data: Dataset;
  private readonly options: MockOptions;
  private sequence = 0;

  constructor(options: MockOptions = {}) {
    this.data = buildDataset();
    this.options = options;
  }

  private async settle<T>(value: T): Promise<T> {
    const latency = this.options.latencyMs ?? DEFAULT_LATENCY_MS;
    if (latency > 0) {
      await new Promise((resolve) => setTimeout(resolve, latency));
    }
    if (this.options.failAll === true) {
      throw new Error('Mock repository is configured to fail');
    }
    return value;
  }

  private assertWritesAllowed(): void {
    if (this.options.failWrites === true) {
      throw new Error('Saving is unavailable right now');
    }
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-new-${this.sequence}`;
  }

  private now(): string {
    return '2026-09-13T10:00:00.000Z';
  }

  async getSessionUser(): Promise<SessionUser | null> {
    const profileId = this.options.actingProfileId ?? 'profile-0001';
    const profile = this.data.profiles.find((p) => p.id === profileId);
    if (profile === undefined) return this.settle(null);

    return this.settle({
      profile,
      roles: this.data.profileRoles.filter((r) => r.profileId === profile.id).map((r) => r.role),
      assignment: this.data.classAssignments.find((a) => a.profileId === profile.id) ?? null,
    });
  }

  async getActiveSchoolYear(): Promise<SchoolYear | null> {
    return this.settle(this.data.schoolYears.find((y) => y.status === 'active') ?? null);
  }

  async listSchoolYears(): Promise<SchoolYear[]> {
    return this.settle([...this.data.schoolYears]);
  }

  async listQuarters(schoolYearId: Uuid): Promise<Quarter[]> {
    return this.settle(
      this.data.quarters
        .filter((q) => q.schoolYearId === schoolYearId)
        .sort((a, b) => a.ordinal - b.ordinal),
    );
  }

  async getCurrentQuarter(schoolYearId: Uuid, on: DateOnly): Promise<Quarter | null> {
    const quarters = this.data.quarters.filter((q) => q.schoolYearId === schoolYearId);
    const match = quarters.find((q) => q.startsOn <= on && on <= q.endsOn);
    return this.settle(match ?? quarters[0] ?? null);
  }

  async listCategories(): Promise<Category[]> {
    return this.settle([...this.data.categories].sort((a, b) => a.displayOrder - b.displayOrder));
  }

  async listClasses(schoolYearId: Uuid, categoryId?: Uuid): Promise<ClassWithContext[]> {
    const rows = this.data.classes
      .filter((c) => c.schoolYearId === schoolYearId && !c.isArchived)
      .filter((c) => categoryId === undefined || c.categoryId === categoryId)
      .map((cls) => this.decorateClass(cls.id))
      .filter((row): row is ClassWithContext => row !== null);

    return this.settle(rows);
  }

  async getClass(classId: Uuid): Promise<ClassWithContext | null> {
    return this.settle(this.decorateClass(classId));
  }

  private decorateClass(classId: Uuid): ClassWithContext | null {
    const cls = this.data.classes.find((c) => c.id === classId);
    if (cls === undefined) return null;

    const category = this.data.categories.find((c) => c.id === cls.categoryId);
    if (category === undefined) return null;

    const assignments = this.data.classAssignments
      .filter((a) => a.classId === cls.id)
      .flatMap((assignment) => {
        const profile = this.data.profiles.find((p) => p.id === assignment.profileId);
        return profile === undefined ? [] : [{ assignment, profile }];
      });

    return {
      class: cls,
      category,
      assignments,
      enrolledCount: this.data.enrollments.filter((e) => e.classId === cls.id && e.endedOn === null)
        .length,
    };
  }

  async listQuarterSessions(classId: Uuid, quarterId: Uuid): Promise<ClassSession[]> {
    return this.settle(
      this.data.classSessions
        .filter((s) => s.classId === classId && s.quarterId === quarterId)
        .sort((a, b) => a.weekOrdinal - b.weekOrdinal),
    );
  }

  async getClassSession(classSessionId: Uuid): Promise<ClassSession | null> {
    return this.settle(this.data.classSessions.find((s) => s.id === classSessionId) ?? null);
  }

  async getSessionForDate(classId: Uuid, on: DateOnly): Promise<ClassSession | null> {
    return this.settle(
      this.data.classSessions.find((s) => s.classId === classId && s.sessionDate === on) ?? null,
    );
  }

  async getRoster(classSessionId: Uuid): Promise<RosterRow[]> {
    const session = this.data.classSessions.find((s) => s.id === classSessionId);
    if (session === undefined) return this.settle([]);

    const rows = this.data.enrollments
      .filter((e) => e.classId === session.classId && e.endedOn === null)
      .flatMap<RosterRow>((enrollment) => {
        const student = this.data.students.find((s) => s.id === enrollment.studentId);
        if (student === undefined) return [];

        return [
          {
            student,
            enrollment,
            entry:
              this.data.registerEntries.find(
                (r) => r.classSessionId === classSessionId && r.studentId === student.id,
              ) ?? null,
          },
        ];
      })
      .sort((a, b) => a.student.fullName.localeCompare(b.student.fullName));

    return this.settle(rows);
  }

  async getClassSummary(classSessionId: Uuid): Promise<ClassSummary> {
    const session = this.data.classSessions.find((s) => s.id === classSessionId);
    const roster = session
      ? this.data.enrollments.filter((e) => e.classId === session.classId && e.endedOn === null)
      : [];
    const entries = this.data.registerEntries.filter((r) => r.classSessionId === classSessionId);

    const totals = entries.reduce(
      (acc, entry) => {
        acc[entry.attendance] += 1;
        acc.score += sessionScore({
          attendance: entry.attendance,
          participation: entry.participationScore,
          classwork: entry.classworkScore,
        });
        return acc;
      },
      { present: 0, late: 0, absent: 0, score: 0 },
    );

    return this.settle({
      present: totals.present,
      late: totals.late,
      absent: totals.absent,
      unrecorded: roster.length - entries.length,
      averageScore: entries.length === 0 ? 0 : totals.score / entries.length,
      offeringAmount: session?.offeringAmount ?? null,
    });
  }

  async saveRegisterEntry(input: SaveRegisterEntryInput): Promise<RegisterEntry> {
    this.assertWritesAllowed();

    const absent = input.attendance === 'absent';
    const participation = absent ? 0 : clamp(input.participationScore, MAX_PARTICIPATION);
    const classwork = absent ? 0 : clamp(input.classworkScore, MAX_CLASSWORK);

    const existing = this.data.registerEntries.find(
      (r) => r.classSessionId === input.classSessionId && r.studentId === input.studentId,
    );

    if (existing !== undefined) {
      existing.attendance = input.attendance;
      existing.participationScore = participation;
      existing.classworkScore = classwork;
      existing.updatedAt = this.now();
      return this.settle(existing);
    }

    const created: RegisterEntry = {
      id: this.nextId('entry'),
      classSessionId: input.classSessionId,
      studentId: input.studentId,
      attendance: input.attendance,
      participationScore: participation,
      classworkScore: classwork,
      recordedBy: this.options.actingProfileId ?? 'profile-0001',
      recordedAt: this.now(),
      updatedAt: this.now(),
    };

    this.data.registerEntries.push(created);
    return this.settle(created);
  }

  async saveSessionOffering(classSessionId: Uuid, amount: number | null): Promise<ClassSession> {
    this.assertWritesAllowed();

    const session = this.data.classSessions.find((s) => s.id === classSessionId);
    if (session === undefined) throw new Error(`Unknown class session: ${classSessionId}`);
    if (amount !== null && amount < 0) throw new Error('Offering cannot be negative');

    session.offeringAmount = amount;
    return this.settle(session);
  }

  async listSessionVisitors(classSessionId: Uuid): Promise<VisitorRosterRow[]> {
    const session = this.data.classSessions.find((s) => s.id === classSessionId);
    if (session === undefined) return this.settle([]);

    const rows = this.data.visitors
      .filter((v) => v.classId === session.classId && v.convertedStudentId === null)
      .filter((v) => v.firstSeenOn <= session.sessionDate)
      .map<VisitorRosterRow>((visitor) => ({
        visitor,
        attendance:
          this.data.visitorAttendance.find(
            (a) => a.visitorId === visitor.id && a.classSessionId === classSessionId,
          ) ?? null,
        attendedCount: this.attendedCount(visitor.id),
        isConvertible: this.attendedCount(visitor.id) >= CONVERSION_THRESHOLD,
      }))
      // Most recent arrivals first, so a new guest is at the top of the register.
      .sort((a, b) => b.visitor.firstSeenOn.localeCompare(a.visitor.firstSeenOn));

    return this.settle(rows);
  }

  private attendedCount(visitorId: Uuid): number {
    return this.data.visitorAttendance.filter(
      (a) => a.visitorId === visitorId && a.attendance !== 'absent',
    ).length;
  }

  async addVisitor(input: CreateVisitorInput): Promise<Visitor> {
    this.assertWritesAllowed();

    const session = this.data.classSessions.find((s) => s.id === input.classSessionId);
    if (session === undefined) throw new Error(`Unknown class session: ${input.classSessionId}`);

    const year = this.data.schoolYears.find((y) => y.status === 'active');
    if (year === undefined) throw new Error('No active school year');

    const created: Visitor = {
      id: this.nextId('visitor'),
      classId: input.classId,
      schoolYearId: year.id,
      fullName: input.fullName,
      phone: input.phone ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      gender: input.gender ?? null,
      heardFrom: input.heardFrom ?? null,
      invitedBy: input.invitedBy ?? null,
      firstSeenOn: session.sessionDate,
      convertedStudentId: null,
      recordedBy: this.options.actingProfileId ?? 'profile-0001',
      createdAt: this.now(),
    };

    this.data.visitors.push(created);
    // Capturing a visitor records them present on the Sunday they were seen.
    this.data.visitorAttendance.push({
      id: this.nextId('visitatt'),
      visitorId: created.id,
      classSessionId: input.classSessionId,
      attendance: 'present',
      participationScore: 0,
      classworkScore: 0,
      recordedBy: created.recordedBy,
      recordedAt: this.now(),
      updatedAt: this.now(),
    });

    return this.settle(created);
  }

  async saveVisitorAttendance(input: SaveVisitorAttendanceInput): Promise<VisitorAttendance> {
    this.assertWritesAllowed();

    const absent = input.attendance === 'absent';
    const participation = absent ? 0 : clamp(input.participationScore, MAX_PARTICIPATION);
    const classwork = absent ? 0 : clamp(input.classworkScore, MAX_CLASSWORK);

    const existing = this.data.visitorAttendance.find(
      (a) => a.visitorId === input.visitorId && a.classSessionId === input.classSessionId,
    );

    if (existing !== undefined) {
      existing.attendance = input.attendance;
      existing.participationScore = participation;
      existing.classworkScore = classwork;
      existing.updatedAt = this.now();
      return this.settle(existing);
    }

    const created: VisitorAttendance = {
      id: this.nextId('visitatt'),
      visitorId: input.visitorId,
      classSessionId: input.classSessionId,
      attendance: input.attendance,
      participationScore: participation,
      classworkScore: classwork,
      recordedBy: this.options.actingProfileId ?? 'profile-0001',
      recordedAt: this.now(),
      updatedAt: this.now(),
    };

    this.data.visitorAttendance.push(created);
    return this.settle(created);
  }

  async convertVisitorToStudent(visitorId: Uuid, classId: Uuid): Promise<Student> {
    const visitor = this.data.visitors.find((v) => v.id === visitorId);
    if (visitor === undefined) throw new Error(`Unknown visitor: ${visitorId}`);

    const cls = this.data.classes.find((c) => c.id === classId);
    if (cls === undefined) throw new Error(`Unknown class: ${classId}`);

    const category = this.data.categories.find((c) => c.id === cls.categoryId);
    if (category === undefined) throw new Error(`Class ${classId} has no category`);

    const student = await this.createStudentInternal(
      {
        fullName: visitor.fullName,
        gender: visitor.gender ?? 'male',
        categoryCode: category.code,
        phone: visitor.phone,
        email: visitor.email,
        address: visitor.address,
      },
      classId,
    );

    student.convertedFromVisitorId = visitor.id;

    visitor.convertedStudentId = student.id;

    return this.settle(student);
  }

  async listClassVisitors(classId: Uuid): Promise<VisitorRecord[]> {
    const records = this.data.visitors
      .filter((v) => v.classId === classId)
      .map<VisitorRecord>((visitor) => {
        const marks = this.data.visitorAttendance.filter((a) => a.visitorId === visitor.id);
        const attended = marks.filter((a) => a.attendance !== 'absent').length;

        return {
          visitor,
          attendedCount: attended,
          sessionsMarked: marks.length,
          isConvertible: attended >= CONVERSION_THRESHOLD && visitor.convertedStudentId === null,
        };
      });

    return this.settle(records.sort((a, b) => b.attendedCount - a.attendedCount));
  }

  async getQuarterClassSummary(
    classId: Uuid,
    quarterId: Uuid,
    today: DateOnly,
  ): Promise<QuarterClassSummary> {
    const sessions = this.data.classSessions
      .filter((s) => s.classId === classId && s.quarterId === quarterId)
      .sort((a, b) => a.weekOrdinal - b.weekOrdinal);

    const enrolled = this.data.enrollments.filter(
      (e) => e.classId === classId && e.endedOn === null,
    ).length;

    let recordedSessions = 0;
    let attendedSum = 0;
    let scoreSum = 0;
    let entryCount = 0;

    for (const session of sessions) {
      const entries = this.data.registerEntries.filter((r) => r.classSessionId === session.id);
      if (entries.length === 0) continue;

      recordedSessions += 1;
      attendedSum += entries.filter((e) => e.attendance !== 'absent').length;

      for (const entry of entries) {
        scoreSum += sessionScore({
          attendance: entry.attendance,
          participation: entry.participationScore,
          classwork: entry.classworkScore,
        });
        entryCount += 1;
      }
    }

    // The session for today, or the most recent one that has passed.
    const currentSession =
      sessions.find((s) => s.sessionDate === today) ??
      [...sessions].reverse().find((s) => s.sessionDate <= today) ??
      sessions[0] ??
      null;

    return this.settle({
      sessionsRecorded: recordedSessions,
      sessionsTotal: sessions.length,
      averageAttendanceRate:
        recordedSessions === 0 || enrolled === 0 ? 0 : attendedSum / (recordedSessions * enrolled),
      averageScore: entryCount === 0 ? 0 : scoreSum / entryCount,
      currentSession,
      currentSessionRecorded:
        currentSession === null
          ? 0
          : this.data.registerEntries.filter((r) => r.classSessionId === currentSession.id).length,
    });
  }

  async listRosterChanges(classId: Uuid): Promise<RosterChange[]> {
    const changes = this.data.enrollments
      .filter((e) => e.classId === classId)
      .flatMap<RosterChange>((enrollment) => {
        const student = this.data.students.find((s) => s.id === enrollment.studentId);
        if (student === undefined) return [];

        const rows: RosterChange[] = [
          {
            id: `${enrollment.id}-added`,
            student,
            action: 'added',
            reason: null,
            occurredOn: enrollment.startedOn,
          },
        ];

        if (enrollment.endedOn !== null) {
          rows.push({
            id: `${enrollment.id}-removed`,
            student,
            action: 'removed',
            reason: enrollment.endReason,
            occurredOn: enrollment.endedOn,
          });
        }

        return rows;
      });

    return this.settle(changes.sort((a, b) => b.occurredOn.localeCompare(a.occurredOn)));
  }

  async removeFromClass(
    studentId: Uuid,
    classId: Uuid,
    reason: EnrollmentEndReason,
  ): Promise<Enrollment> {
    const enrollment = this.data.enrollments.find(
      (e) => e.studentId === studentId && e.classId === classId && e.endedOn === null,
    );
    if (enrollment === undefined) {
      throw new Error('That student has no open enrollment in this class');
    }

    enrollment.endedOn = this.now().slice(0, 10);
    enrollment.endReason = reason;
    return this.settle(enrollment);
  }

  async listStudents(query: StudentQuery): Promise<Paginated<Student>> {
    const search = query.search?.trim().toLowerCase() ?? '';
    const openEnrollments = this.data.enrollments.filter((e) => e.endedOn === null);

    const classIdsForCategory = new Set(
      this.data.classes
        .filter((c) => query.categoryId === undefined || c.categoryId === query.categoryId)
        .map((c) => c.id),
    );

    const matches = this.data.students.filter((student) => {
      if (query.includeInactive !== true && !student.isActive) return false;

      if (search.length > 0) {
        const hit =
          student.fullName.toLowerCase().includes(search) ||
          student.studentCode.toLowerCase() === search;
        if (!hit) return false;
      }

      const enrollment = openEnrollments.find((e) => e.studentId === student.id);
      if (query.classId !== undefined) {
        return enrollment?.classId === query.classId;
      }
      if (query.categoryId !== undefined) {
        return enrollment !== undefined && classIdsForCategory.has(enrollment.classId);
      }
      return true;
    });

    const offset = query.offset ?? 0;
    const limit = query.limit ?? matches.length;

    return this.settle({
      rows: matches
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
        .slice(offset, offset + limit),
      total: matches.length,
    });
  }

  async getStudent(studentId: Uuid): Promise<Student | null> {
    return this.settle(this.data.students.find((s) => s.id === studentId) ?? null);
  }

  async getStudentDetail(studentId: Uuid): Promise<StudentDetail | null> {
    const student = this.data.students.find((s) => s.id === studentId);
    if (student === undefined) return this.settle(null);

    const enrollments = this.data.enrollments
      .filter((e) => e.studentId === studentId)
      .sort((a, b) => b.startedOn.localeCompare(a.startedOn));

    const open = enrollments.find((e) => e.endedOn === null);
    const currentClass =
      open === undefined ? null : (this.data.classes.find((c) => c.id === open.classId) ?? null);

    const quarters = this.data.quarters.filter(
      (q) => q.schoolYearId === (open?.schoolYearId ?? this.data.schoolYears[0]?.id),
    );

    const quarterTotals = await Promise.all(
      quarters.map(async (quarter) => ({
        quarter,
        totals: await this.getStudentTotals(studentId, quarter.id),
      })),
    );

    return this.settle({
      student,
      category:
        currentClass === null
          ? null
          : (this.data.categories.find((c) => c.id === currentClass.categoryId) ?? null),
      currentClass,
      enrollments: enrollments.map((enrollment) => ({
        enrollment,
        className:
          this.data.classes.find((c) => c.id === enrollment.classId)?.name ?? 'Unknown class',
      })),
      quarterTotals,
      originVisitor:
        student.convertedFromVisitorId === null
          ? null
          : (this.data.visitors.find((v) => v.id === student.convertedFromVisitorId) ?? null),
    });
  }

  async listStudentSessions(studentId: Uuid, today: DateOnly): Promise<StudentSessionEntry[]> {
    const classIds = new Set(
      this.data.enrollments.filter((e) => e.studentId === studentId).map((e) => e.classId),
    );

    const rows = this.data.classSessions
      .filter((session) => classIds.has(session.classId))
      .map<StudentSessionEntry>((session) => ({
        session,
        className: this.data.classes.find((c) => c.id === session.classId)?.name ?? 'Unknown class',
        entry:
          this.data.registerEntries.find(
            (r) => r.classSessionId === session.id && r.studentId === studentId,
          ) ?? null,
      }))
      // Sundays that have happened first, most recent at the top; future ones last.
      .sort((a, b) => {
        const aFuture = a.session.sessionDate > today ? 1 : 0;
        const bFuture = b.session.sessionDate > today ? 1 : 0;
        if (aFuture !== bFuture) return aFuture - bFuture;
        return b.session.sessionDate.localeCompare(a.session.sessionDate);
      });

    return this.settle(rows);
  }

  async listExistingForDuplicateCheck(): Promise<
    Array<{
      fullName: string;
      categoryCode: CategoryCode;
      dobDay: number | null;
      dobMonth: number | null;
    }>
  > {
    const rows = this.data.students.flatMap((student) => {
      const enrollment = this.data.enrollments.find(
        (e) => e.studentId === student.id && e.endedOn === null,
      );
      if (enrollment === undefined) return [];

      const cls = this.data.classes.find((c) => c.id === enrollment.classId);
      const category = this.data.categories.find((c) => c.id === cls?.categoryId);
      if (category === undefined) return [];

      return [
        {
          fullName: student.fullName,
          categoryCode: category.code,
          dobDay: student.dobDay,
          dobMonth: student.dobMonth,
        },
      ];
    });

    return this.settle(rows);
  }

  async importStudents(rows: readonly ImportCandidate[]): Promise<ImportOutcome> {
    this.assertWritesAllowed();

    const year = this.data.schoolYears.find((y) => y.status === 'active');
    if (year === undefined) throw new Error('No active school year');

    // Resolve every class before writing anything, so the import is all or nothing.
    const resolved = new Map<string, string>();
    const unresolved = new Set<string>();

    for (const row of rows) {
      const key = `${row.categoryCode}|${row.className.toLowerCase()}`;
      if (resolved.has(key) || unresolved.has(row.className)) continue;

      const category = this.data.categories.find((c) => c.code === row.categoryCode);
      const cls = this.data.classes.find(
        (c) =>
          c.categoryId === category?.id &&
          c.schoolYearId === year.id &&
          c.name.toLowerCase() === row.className.toLowerCase(),
      );

      if (cls === undefined) unresolved.add(row.className);
      else resolved.set(key, cls.id);
    }

    if (unresolved.size > 0) {
      return this.settle({ created: [], unresolvedClasses: [...unresolved] });
    }

    const created: Student[] = [];
    for (const row of rows) {
      const classId = resolved.get(`${row.categoryCode}|${row.className.toLowerCase()}`);
      if (classId === undefined) continue;

      created.push(
        await this.createStudentInternal(
          {
            fullName: row.fullName,
            gender: row.gender,
            categoryCode: row.categoryCode,
            dobDay: row.dobDay,
            dobMonth: row.dobMonth,
            dobYear: row.dobYear,
            phone: row.phone,
            email: row.email,
            address: row.address,
            occupation: row.occupation,
            guardianName: row.guardianName,
            guardianPhone: row.guardianPhone,
          },
          classId,
        ),
      );
    }

    return this.settle({ created, unresolvedClasses: [] });
  }

  async createStudent(input: CreateStudentInput, classId: Uuid): Promise<Student> {
    return this.settle(await this.createStudentInternal(input, classId));
  }

  private async createStudentInternal(input: CreateStudentInput, classId: Uuid): Promise<Student> {
    const year = this.data.schoolYears.find((y) => y.status === 'active');
    if (year === undefined) throw new Error('No active school year');

    const sequence = this.nextSequenceFor(input.categoryCode);
    const yearStart = Number(year.startsOn.slice(0, 4));

    const student: Student = {
      id: this.nextId('student'),
      studentCode: studentCode(input.categoryCode, yearStart, sequence),
      fullName: input.fullName,
      gender: input.gender,
      dobDay: input.dobDay ?? null,
      dobMonth: input.dobMonth ?? null,
      dobYear: input.dobYear ?? null,
      phone: input.phone ?? null,
      email: input.email ?? null,
      address: input.address ?? null,
      occupation: input.occupation ?? null,
      guardianName: input.guardianName ?? null,
      guardianPhone: input.guardianPhone ?? null,
      isActive: true,
      convertedFromVisitorId: null,
      createdAt: this.now(),
    };

    this.data.students.push(student);
    this.data.enrollments.push({
      id: this.nextId('enrollment'),
      studentId: student.id,
      classId,
      schoolYearId: year.id,
      startedOn: this.now().slice(0, 10),
      endedOn: null,
      endReason: null,
      createdAt: this.now(),
    });

    return student;
  }

  private nextSequenceFor(category: CategoryCode): number {
    const prefix = studentCode(category, 0, 0).split('-')[2] ?? '';
    const used = this.data.students
      .filter((s) => s.studentCode.includes(`-${prefix}-`))
      .map((s) => Number(s.studentCode.split('-').at(-1) ?? 0));

    return Math.max(0, ...used) + 1;
  }

  async listEnrollments(studentId: Uuid): Promise<Enrollment[]> {
    return this.settle(this.data.enrollments.filter((e) => e.studentId === studentId));
  }

  async enrollStudent(studentId: Uuid, classId: Uuid): Promise<Enrollment> {
    const year = this.data.schoolYears.find((y) => y.status === 'active');
    if (year === undefined) throw new Error('No active school year');

    const open = this.data.enrollments.find(
      (e) => e.studentId === studentId && e.schoolYearId === year.id && e.endedOn === null,
    );
    if (open !== undefined) {
      throw new Error('Student already has an open enrollment this year');
    }

    const created: Enrollment = {
      id: this.nextId('enrollment'),
      studentId,
      classId,
      schoolYearId: year.id,
      startedOn: this.now().slice(0, 10),
      endedOn: null,
      endReason: null,
      createdAt: this.now(),
    };

    this.data.enrollments.push(created);
    return this.settle(created);
  }

  async endEnrollment(enrollmentId: Uuid, reason: EnrollmentEndReason): Promise<Enrollment> {
    const enrollment = this.data.enrollments.find((e) => e.id === enrollmentId);
    if (enrollment === undefined) throw new Error(`Unknown enrollment: ${enrollmentId}`);

    enrollment.endedOn = this.now().slice(0, 10);
    enrollment.endReason = reason;
    return this.settle(enrollment);
  }

  async getStudentTotals(studentId: Uuid, quarterId?: Uuid): Promise<StudentScoreTotals> {
    const sessionIds = new Set(
      this.data.classSessions
        .filter((s) => quarterId === undefined || s.quarterId === quarterId)
        .map((s) => s.id),
    );

    const entries = this.data.registerEntries.filter(
      (r) => r.studentId === studentId && sessionIds.has(r.classSessionId),
    );

    const totals = entries.reduce(
      (acc, entry) => {
        acc[entry.attendance] += 1;
        acc.score += sessionScore({
          attendance: entry.attendance,
          participation: entry.participationScore,
          classwork: entry.classworkScore,
        });
        return acc;
      },
      { present: 0, late: 0, absent: 0, score: 0 },
    );

    return this.settle({
      studentId,
      sessionsRecorded: entries.length,
      presentCount: totals.present,
      lateCount: totals.late,
      absentCount: totals.absent,
      totalScore: totals.score,
      maxPossibleScore: entries.length * MAX_SESSION_SCORE,
    });
  }

  async listWorkforce(
    schoolYearId: Uuid,
  ): Promise<Array<{ profile: Profile; assignment: ClassAssignment | null }>> {
    const workforceIds = new Set(
      this.data.profileRoles.filter((r) => r.role === 'workforce').map((r) => r.profileId),
    );

    return this.settle(
      this.data.profiles
        .filter((p) => workforceIds.has(p.id))
        .map((profile) => ({
          profile,
          assignment:
            this.data.classAssignments.find(
              (a) => a.profileId === profile.id && a.schoolYearId === schoolYearId,
            ) ?? null,
        })),
    );
  }

  async getProfile(profileId: Uuid): Promise<Profile | null> {
    return this.settle(this.data.profiles.find((p) => p.id === profileId) ?? null);
  }

  async assignToClass(
    profileId: Uuid,
    classId: Uuid,
    position: ClassPosition,
  ): Promise<ClassAssignment> {
    const year = this.data.schoolYears.find((y) => y.status === 'active');
    if (year === undefined) throw new Error('No active school year');

    const existing = this.data.classAssignments.find(
      (a) => a.profileId === profileId && a.schoolYearId === year.id,
    );
    if (existing !== undefined) {
      throw new Error('Profile is already assigned to a class this year');
    }

    const created: ClassAssignment = {
      id: this.nextId('assignment'),
      classId,
      profileId,
      schoolYearId: year.id,
      position,
      createdAt: this.now(),
    };

    this.data.classAssignments.push(created);
    return this.settle(created);
  }

  async listPrepSessions(schoolYearId: Uuid): Promise<PrepSession[]> {
    return this.settle(
      this.data.prepSessions
        .filter((s) => s.schoolYearId === schoolYearId)
        .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate)),
    );
  }

  async getPrepSession(prepSessionId: Uuid): Promise<PrepSession | null> {
    return this.settle(this.data.prepSessions.find((s) => s.id === prepSessionId) ?? null);
  }

  async listPrepAttendance(prepSessionId: Uuid): Promise<PrepAttendance[]> {
    return this.settle(this.data.prepAttendance.filter((a) => a.prepSessionId === prepSessionId));
  }

  async markPrepAttendance(
    prepSessionId: Uuid,
    profileId: Uuid,
    status: AttendanceStatus,
  ): Promise<PrepAttendance> {
    const existing = this.data.prepAttendance.find(
      (a) => a.prepSessionId === prepSessionId && a.profileId === profileId,
    );

    if (existing !== undefined) {
      if (existing.source === 'self_checkin' || existing.source === 'webhook') {
        throw new Error('Self check-in attendance cannot be overridden manually');
      }
      existing.status = status;
      existing.markedBy = this.options.actingProfileId ?? 'profile-0001';
      return this.settle(existing);
    }

    const created: PrepAttendance = {
      id: this.nextId('prepatt'),
      prepSessionId,
      profileId,
      status,
      minutesPresent: 0,
      freeThursdayUsed: false,
      source: 'manual',
      markedBy: this.options.actingProfileId ?? 'profile-0001',
      recordedAt: this.now(),
    };

    this.data.prepAttendance.push(created);
    return this.settle(created);
  }

  async getPrepStanding(profileId: Uuid, schoolYearId: Uuid): Promise<WorkerPrepStanding> {
    const year = this.data.schoolYears.find((y) => y.id === schoolYearId);
    const profile = this.data.profiles.find((p) => p.id === profileId);
    const allowance = year?.freeThursdayAllowance ?? 0;

    if (profile?.isAlwaysRemote === true) {
      return this.settle({
        profileId,
        allowance: 0,
        used: 0,
        remaining: 0,
        isExempt: true,
      });
    }

    const sessionIds = new Set(
      this.data.prepSessions
        .filter((s) => s.schoolYearId === schoolYearId && s.mode !== 'combined')
        .map((s) => s.id),
    );

    const used = this.data.passRequests.filter(
      (r) => r.profileId === profileId && r.consumedAllowance && sessionIds.has(r.prepSessionId),
    ).length;

    return this.settle({
      profileId,
      allowance,
      used,
      remaining: Math.max(0, allowance - used),
      isExempt: false,
    });
  }

  async listPassRequests(prepSessionId: Uuid): Promise<PassRequest[]> {
    return this.settle(this.data.passRequests.filter((r) => r.prepSessionId === prepSessionId));
  }

  async requestFreeThursday(prepSessionId: Uuid, profileId: Uuid): Promise<PassRequest> {
    const session = this.data.prepSessions.find((s) => s.id === prepSessionId);
    if (session === undefined) throw new Error(`Unknown prep session: ${prepSessionId}`);

    const standing = await this.getPrepStanding(profileId, session.schoolYearId);
    if (standing.isExempt) throw new Error('Always-remote workers do not use passes');
    if (standing.remaining <= 0) throw new Error('No free Thursdays remaining');

    const created: PassRequest = {
      id: this.nextId('pass'),
      prepSessionId,
      profileId,
      status: 'requested',
      consumedAllowance: true,
      grantedBy: null,
      requestedAt: this.now(),
    };

    this.data.passRequests.push(created);
    return this.settle(created);
  }

  async grantExtraPass(
    prepSessionId: Uuid,
    profileId: Uuid,
    grantedBy: Uuid,
  ): Promise<PassRequest> {
    const session = this.data.prepSessions.find((s) => s.id === prepSessionId);
    if (session === undefined) throw new Error(`Unknown prep session: ${prepSessionId}`);

    const year = this.data.schoolYears.find((y) => y.id === session.schoolYearId);
    const allowance = year?.weeklyGrantAllowance ?? 0;

    if ((await this.countWeeklyGrants(prepSessionId)) >= allowance) {
      throw new Error(`Weekly grant allowance of ${allowance} is exhausted`);
    }

    const created: PassRequest = {
      id: this.nextId('pass'),
      prepSessionId,
      profileId,
      status: 'granted',
      consumedAllowance: false,
      grantedBy,
      requestedAt: this.now(),
    };

    this.data.passRequests.push(created);
    return this.settle(created);
  }

  async countWeeklyGrants(prepSessionId: Uuid): Promise<number> {
    return this.settle(
      this.data.passRequests.filter(
        (r) => r.prepSessionId === prepSessionId && r.grantedBy !== null,
      ).length,
    );
  }

  async listSundayAttendance(schoolYearId: Uuid, on: DateOnly): Promise<SundayAttendance[]> {
    return this.settle(
      this.data.sundayAttendance.filter(
        (a) => a.schoolYearId === schoolYearId && a.sessionDate === on,
      ),
    );
  }

  async markSundayAttendance(
    schoolYearId: Uuid,
    profileId: Uuid,
    on: DateOnly,
    status: AttendanceStatus,
  ): Promise<SundayAttendance> {
    const existing = this.data.sundayAttendance.find(
      (a) => a.profileId === profileId && a.sessionDate === on,
    );

    if (existing !== undefined) {
      existing.status = status;
      return this.settle(existing);
    }

    const created: SundayAttendance = {
      id: this.nextId('sunatt'),
      schoolYearId,
      quarterId: null,
      profileId,
      sessionDate: on,
      status,
      markedBy: this.options.actingProfileId ?? 'profile-0001',
      recordedAt: this.now(),
    };

    this.data.sundayAttendance.push(created);
    return this.settle(created);
  }
}

function clamp(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(Math.trunc(value), max);
}
