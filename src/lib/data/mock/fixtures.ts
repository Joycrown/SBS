import { quarterSundays, prepDateForSunday } from '@/lib/domain/calendar';
import { studentCode } from '@/lib/domain/studentCode';
import type {
  AttendanceStatus,
  Category,
  CategoryCode,
  Class,
  ClassAssignment,
  ClassSession,
  Enrollment,
  Gender,
  PassRequest,
  PrepAttendance,
  PrepSession,
  Profile,
  ProfileRole,
  Quarter,
  RegisterEntry,
  SchoolYear,
  Student,
  SundayAttendance,
  Visitor,
  VisitorAttendance,
} from '@/lib/data/types';
import { FEMALE_FIRST_NAMES, HEARD_FROM, MALE_FIRST_NAMES, OCCUPATIONS, SURNAMES } from './names';
import { createRandom, pick, randomInt } from './random';

export interface Dataset {
  schoolYears: SchoolYear[];
  quarters: Quarter[];
  categories: Category[];
  classes: Class[];
  profiles: Profile[];
  profileRoles: ProfileRole[];
  classAssignments: ClassAssignment[];
  students: Student[];
  enrollments: Enrollment[];
  classSessions: ClassSession[];
  registerEntries: RegisterEntry[];
  visitors: Visitor[];
  visitorAttendance: VisitorAttendance[];
  prepSessions: PrepSession[];
  prepAttendance: PrepAttendance[];
  passRequests: PassRequest[];
  sundayAttendance: SundayAttendance[];
}

const SEED = 20260819;
const YEAR_START = 2026;
const YEAR_STARTS_ON = '2026-08-02';
const YEAR_ENDS_ON = '2027-07-25';
const RECORDED_WEEKS = 6;
const FREE_THURSDAY_ALLOWANCE = 5;

const CATEGORY_PLAN: Array<{
  code: CategoryCode;
  name: string;
  classCount: number;
  studentsPerClass: number;
}> = [
  { code: 'adults', name: 'Adults', classCount: 4, studentsPerClass: 14 },
  { code: 'youths', name: 'Youths', classCount: 3, studentsPerClass: 13 },
  { code: 'teenagers', name: 'Teenagers', classCount: 3, studentsPerClass: 12 },
  { code: 'children', name: 'Children', classCount: 2, studentsPerClass: 11 },
];

const QUARTER_PLAN: Array<{ ordinal: 1 | 2 | 3 | 4; label: string; lessonCount: 12 | 13 }> = [
  { ordinal: 1, label: 'First Quarter', lessonCount: 13 },
  { ordinal: 2, label: 'Second Quarter', lessonCount: 12 },
  { ordinal: 3, label: 'Third Quarter', lessonCount: 13 },
  { ordinal: 4, label: 'Fourth Quarter', lessonCount: 12 },
];

function id(prefix: string, index: number): string {
  return `${prefix}-${String(index).padStart(4, '0')}`;
}

const CREATED_AT = '2026-08-01T09:00:00.000Z';

export function buildDataset(): Dataset {
  const random = createRandom(SEED);

  const schoolYear: SchoolYear = {
    id: 'year-2026',
    label: '2026/2027',
    startsOn: YEAR_STARTS_ON,
    endsOn: YEAR_ENDS_ON,
    status: 'active',
    freeThursdayAllowance: FREE_THURSDAY_ALLOWANCE,
    weeklyGrantAllowance: 2,
    createdAt: CREATED_AT,
  };

  const quarters: Quarter[] = [];
  let quarterCursor = YEAR_STARTS_ON;

  for (const plan of QUARTER_PLAN) {
    const sundays = quarterSundays(quarterCursor, plan.lessonCount);
    const last = sundays[sundays.length - 1] ?? quarterCursor;

    quarters.push({
      id: `quarter-${plan.ordinal}`,
      schoolYearId: schoolYear.id,
      ordinal: plan.ordinal,
      label: plan.label,
      startsOn: sundays[0] ?? quarterCursor,
      endsOn: last,
      lessonCount: plan.lessonCount,
      createdAt: CREATED_AT,
    });

    quarterCursor = last;
  }

  const categories: Category[] = CATEGORY_PLAN.map((plan, index) => ({
    id: `category-${plan.code}`,
    code: plan.code,
    name: plan.name,
    displayOrder: index + 1,
  }));

  const classes: Class[] = [];
  for (const plan of CATEGORY_PLAN) {
    for (let n = 0; n < plan.classCount; n += 1) {
      const letter = String.fromCharCode(65 + n);
      classes.push({
        id: `class-${plan.code}-${letter.toLowerCase()}`,
        schoolYearId: schoolYear.id,
        categoryId: `category-${plan.code}`,
        name: `${plan.name} ${letter}`,
        // The first Adults class is deliberately at capacity.
        capacity: plan.code === 'adults' && n === 0 ? plan.studentsPerClass : 15,
        isArchived: false,
        createdAt: CREATED_AT,
      });
    }
  }

  const profiles: Profile[] = [];
  const profileRoles: ProfileRole[] = [];
  const classAssignments: ClassAssignment[] = [];

  const superAdmin: Profile = {
    id: 'profile-0001',
    authUserId: 'auth-0001',
    fullName: 'Ayoade Olaniyan',
    phone: '08030000001',
    email: 'superadmin@sbs.example',
    gender: 'male',
    isAlwaysRemote: false,
    isActive: true,
    createdAt: CREATED_AT,
  };
  profiles.push(superAdmin);
  profileRoles.push({ profileId: superAdmin.id, role: 'super_admin', grantedAt: CREATED_AT });
  profileRoles.push({ profileId: superAdmin.id, role: 'workforce', grantedAt: CREATED_AT });

  // Three workforce members per class: two teachers and one secretary.
  let profileIndex = 2;
  for (const cls of classes) {
    const positions: Array<'teacher' | 'teacher' | 'secretary'> = [
      'teacher',
      'teacher',
      'secretary',
    ];

    positions.forEach((position, slot) => {
      const gender: Gender = random() < 0.5 ? 'male' : 'female';
      const first = pick(random, gender === 'male' ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES);
      const surname = pick(random, SURNAMES);
      const profile: Profile = {
        id: id('profile', profileIndex),
        authUserId: id('auth', profileIndex),
        fullName: `${first} ${surname}`,
        phone: `080${String(30000000 + profileIndex).slice(0, 8)}`,
        email: `${first.toLowerCase()}.${surname.toLowerCase()}${profileIndex}@sbs.example`,
        gender,
        // Roughly six always-remote workers overall, per the PRD's usage estimate.
        isAlwaysRemote: slot === 0 && random() < 0.2,
        isActive: true,
        createdAt: CREATED_AT,
      };

      profiles.push(profile);
      profileRoles.push({ profileId: profile.id, role: 'workforce', grantedAt: CREATED_AT });
      classAssignments.push({
        id: id('assignment', profileIndex),
        classId: cls.id,
        profileId: profile.id,
        schoolYearId: schoolYear.id,
        position,
        createdAt: CREATED_AT,
      });

      profileIndex += 1;
    });
  }

  const students: Student[] = [];
  const enrollments: Enrollment[] = [];
  const sequenceByCategory = new Map<CategoryCode, number>();
  let studentIndex = 1;

  for (const plan of CATEGORY_PLAN) {
    const categoryClasses = classes.filter((c) => c.categoryId === `category-${plan.code}`);

    for (const cls of categoryClasses) {
      for (let n = 0; n < plan.studentsPerClass; n += 1) {
        const gender: Gender = random() < 0.5 ? 'male' : 'female';
        const first = pick(random, gender === 'male' ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES);
        const surname = pick(random, SURNAMES);
        const sequence = (sequenceByCategory.get(plan.code) ?? 0) + 1;
        sequenceByCategory.set(plan.code, sequence);

        const isMinor = plan.code === 'children' || plan.code === 'teenagers';
        // One student per category carries no contact details at all.
        const withoutContact = n === 0;

        const student: Student = {
          id: id('student', studentIndex),
          studentCode: studentCode(plan.code, YEAR_START, sequence),
          fullName: `${first} ${surname}`,
          gender,
          dobDay: randomInt(random, 1, 28),
          dobMonth: randomInt(random, 1, 12),
          dobYear: isMinor
            ? randomInt(
                random,
                plan.code === 'children' ? 2014 : 2008,
                plan.code === 'children' ? 2019 : 2013,
              )
            : null,
          phone:
            withoutContact || isMinor ? null : `081${String(40000000 + studentIndex).slice(0, 8)}`,
          email:
            withoutContact || isMinor ? null : `${first.toLowerCase()}${studentIndex}@example.com`,
          address: withoutContact ? null : `${randomInt(random, 1, 90)} Church Road, Ibadan`,
          occupation: isMinor ? null : pick(random, OCCUPATIONS),
          guardianName: isMinor ? `${pick(random, MALE_FIRST_NAMES)} ${surname}` : null,
          guardianPhone: isMinor ? `082${String(50000000 + studentIndex).slice(0, 8)}` : null,
          isActive: true,
          convertedFromVisitorId: null,
          createdAt: CREATED_AT,
        };

        students.push(student);
        enrollments.push({
          id: id('enrollment', studentIndex),
          studentId: student.id,
          classId: cls.id,
          schoolYearId: schoolYear.id,
          startedOn: YEAR_STARTS_ON,
          endedOn: null,
          endReason: null,
          createdAt: CREATED_AT,
        });

        studentIndex += 1;
      }
    }
  }

  const firstQuarter = quarters[0];
  if (firstQuarter === undefined) {
    throw new Error('fixture build produced no quarters');
  }

  const allSundays = quarterSundays(firstQuarter.startsOn, firstQuarter.lessonCount);
  const classSessions: ClassSession[] = [];
  const registerEntries: RegisterEntry[] = [];
  const visitors: Visitor[] = [];
  const visitorAttendance: VisitorAttendance[] = [];

  let sessionIndex = 1;
  let entryIndex = 1;
  let visitorIndex = 1;

  for (const cls of classes) {
    allSundays.forEach((sessionDate, weekIndex) => {
      const session: ClassSession = {
        id: id('session', sessionIndex),
        classId: cls.id,
        quarterId: firstQuarter.id,
        sessionDate,
        weekOrdinal: weekIndex + 1,
        offeringAmount:
          weekIndex < RECORDED_WEEKS
            ? Number((randomInt(random, 1500, 9500) / 1).toFixed(2))
            : null,
        lockedAt: null,
        createdAt: CREATED_AT,
      };
      classSessions.push(session);
      sessionIndex += 1;

      if (weekIndex >= RECORDED_WEEKS) return;

      const roster = enrollments.filter((e) => e.classId === cls.id);

      for (const enrollment of roster) {
        // The most recent recorded week is left partly blank so unrecorded states are visible.
        if (weekIndex === RECORDED_WEEKS - 1 && random() < 0.25) continue;

        const roll = random();
        const attendance: AttendanceStatus =
          roll < 0.78 ? 'present' : roll < 0.9 ? 'late' : 'absent';
        const absent = attendance === 'absent';

        registerEntries.push({
          id: id('entry', entryIndex),
          classSessionId: session.id,
          studentId: enrollment.studentId,
          attendance,
          participationScore: absent ? 0 : randomInt(random, 8, 20),
          classworkScore: absent ? 0 : randomInt(random, 5, 15),
          recordedBy: superAdmin.id,
          recordedAt: `${sessionDate}T11:30:00.000Z`,
          updatedAt: `${sessionDate}T11:30:00.000Z`,
        });
        entryIndex += 1;
      }

      if (random() < 0.3) {
        const gender: Gender = random() < 0.5 ? 'male' : 'female';
        const first = pick(random, gender === 'male' ? MALE_FIRST_NAMES : FEMALE_FIRST_NAMES);
        const surname = pick(random, SURNAMES);
        const visitorId = id('visitor', visitorIndex);

        visitors.push({
          id: visitorId,
          classId: cls.id,
          schoolYearId: schoolYear.id,
          fullName: `${first} ${surname}`,
          phone: `083${String(60000000 + visitorIndex).slice(0, 8)}`,
          email: null,
          address: null,
          gender,
          heardFrom: pick(random, HEARD_FROM),
          invitedBy: null,
          firstSeenOn: sessionDate,
          convertedStudentId: null,
          recordedBy: superAdmin.id,
          createdAt: `${sessionDate}T10:15:00.000Z`,
        });
        visitorAttendance.push({
          id: id('visitatt', visitorAttendance.length + 1),
          visitorId,
          classSessionId: session.id,
          attendance: 'present',
          participationScore: randomInt(random, 6, 16),
          classworkScore: randomInt(random, 0, 10),
          recordedBy: superAdmin.id,
          recordedAt: `${sessionDate}T10:15:00.000Z`,
          updatedAt: `${sessionDate}T10:15:00.000Z`,
        });
        visitorIndex += 1;
      }
    });
  }

  // One visitor who has attended three Sundays, so the conversion call to action is reachable,
  // and one who has been marked three times but attended twice, so an absence does not count.
  const adultsA = classes.find((c) => c.id === 'class-adults-a');
  if (adultsA !== undefined) {
    const adultsSessions = classSessions.filter((s) => s.classId === adultsA.id);

    const convertible = {
      id: id('visitor', visitorIndex),
      classId: adultsA.id,
      schoolYearId: schoolYear.id,
      fullName: 'Titilayo Aluko',
      phone: '08099887766',
      email: 'titilayo.aluko@example.com',
      address: '12 Oke-Ado Street, Ibadan',
      gender: 'female' as Gender,
      heardFrom: 'Invited by a member',
      invitedBy: 'Grace Adeyemi',
      firstSeenOn: adultsSessions[0]?.sessionDate ?? YEAR_STARTS_ON,
      convertedStudentId: null,
      recordedBy: superAdmin.id,
      createdAt: `${adultsSessions[0]?.sessionDate ?? YEAR_STARTS_ON}T10:20:00.000Z`,
    };
    visitors.push(convertible);
    visitorIndex += 1;

    adultsSessions.slice(0, 3).forEach((session) => {
      visitorAttendance.push({
        id: id('visitatt', visitorAttendance.length + 1),
        visitorId: convertible.id,
        classSessionId: session.id,
        attendance: 'present',
        participationScore: randomInt(random, 10, 18),
        classworkScore: randomInt(random, 4, 12),
        recordedBy: superAdmin.id,
        recordedAt: `${session.sessionDate}T10:20:00.000Z`,
        updatedAt: `${session.sessionDate}T10:20:00.000Z`,
      });
    });

    const nearly = {
      id: id('visitor', visitorIndex),
      classId: adultsA.id,
      schoolYearId: schoolYear.id,
      fullName: 'Segun Afolabi',
      phone: '08055443322',
      email: null,
      address: null,
      gender: 'male' as Gender,
      heardFrom: 'Neighbour',
      invitedBy: null,
      firstSeenOn: adultsSessions[1]?.sessionDate ?? YEAR_STARTS_ON,
      convertedStudentId: null,
      recordedBy: superAdmin.id,
      createdAt: `${adultsSessions[1]?.sessionDate ?? YEAR_STARTS_ON}T10:25:00.000Z`,
    };
    visitors.push(nearly);
    visitorIndex += 1;

    adultsSessions.slice(1, 4).forEach((session, index) => {
      // Middle Sunday is an absence, so this visitor sits at two attended of three marked.
      const absent = index === 1;
      visitorAttendance.push({
        id: id('visitatt', visitorAttendance.length + 1),
        visitorId: nearly.id,
        classSessionId: session.id,
        attendance: absent ? 'absent' : 'present',
        participationScore: absent ? 0 : randomInt(random, 8, 15),
        classworkScore: absent ? 0 : randomInt(random, 3, 10),
        recordedBy: superAdmin.id,
        recordedAt: `${session.sessionDate}T10:25:00.000Z`,
        updatedAt: `${session.sessionDate}T10:25:00.000Z`,
      });
    });
  }

  const prepSessions: PrepSession[] = [];
  const prepAttendance: PrepAttendance[] = [];
  const passRequests: PassRequest[] = [];
  const sundayAttendance: SundayAttendance[] = [];

  const workforce = profiles.filter((p) =>
    profileRoles.some((r) => r.profileId === p.id && r.role === 'workforce'),
  );

  allSundays.slice(0, RECORDED_WEEKS).forEach((sunday, weekIndex) => {
    const prepDate = prepDateForSunday(sunday);
    // One session in the run is a whole-class online shift, which spends no allowance.
    const mode = weekIndex === 3 ? 'combined' : 'physical';

    const prepSession: PrepSession = {
      id: id('prep', weekIndex + 1),
      schoolYearId: schoolYear.id,
      quarterId: firstQuarter.id,
      sessionDate: prepDate,
      mode,
      durationMinutes: mode === 'combined' ? 185 : 85,
      livekitRoom: mode === 'physical' ? null : `prep-${prepDate}`,
      createdAt: CREATED_AT,
    };
    prepSessions.push(prepSession);

    for (const profile of workforce) {
      const remote = profile.isAlwaysRemote;
      const roll = random();

      let status: AttendanceStatus = roll < 0.85 ? 'present' : 'absent';
      let minutes = status === 'present' ? randomInt(random, 45, 90) : 0;
      let usedPass = false;
      let source: PrepAttendance['source'] = 'manual';

      if (mode === 'combined') {
        source = 'webhook';
        minutes = status === 'present' ? randomInt(random, 120, 185) : 0;
      } else if (remote) {
        source = 'self_checkin';
        status = 'present';
        minutes = randomInt(random, 40, 90);
      } else if (roll > 0.85 && roll < 0.92) {
        // A physical-default worker spending a free Thursday.
        source = 'webhook';
        status = 'present';
        minutes = randomInt(random, 25, 88);
        usedPass = true;

        passRequests.push({
          id: id('pass', passRequests.length + 1),
          prepSessionId: prepSession.id,
          profileId: profile.id,
          status: 'consumed',
          consumedAllowance: true,
          grantedBy: null,
          requestedAt: `${prepDate}T08:00:00.000Z`,
        });
      }

      prepAttendance.push({
        id: id('prepatt', prepAttendance.length + 1),
        prepSessionId: prepSession.id,
        profileId: profile.id,
        status,
        minutesPresent: minutes,
        freeThursdayUsed: usedPass,
        source,
        markedBy: source === 'manual' ? superAdmin.id : null,
        recordedAt: `${prepDate}T19:30:00.000Z`,
      });

      sundayAttendance.push({
        id: id('sunatt', sundayAttendance.length + 1),
        schoolYearId: schoolYear.id,
        quarterId: firstQuarter.id,
        profileId: profile.id,
        sessionDate: sunday,
        status: random() < 0.92 ? 'present' : 'absent',
        markedBy: superAdmin.id,
        recordedAt: `${sunday}T12:00:00.000Z`,
      });
    }
  });

  // Exhaust one worker's allowance so the terminal state is reachable. A combined session spends
  // nobody's balance, so it is never a candidate.
  const exhausted = workforce.find((p) => !p.isAlwaysRemote);
  if (exhausted !== undefined) {
    const spendable = prepSessions.filter((s) => s.mode !== 'combined');

    for (const session of spendable) {
      const spent = passRequests.filter(
        (r) => r.profileId === exhausted.id && r.consumedAllowance,
      ).length;
      if (spent >= FREE_THURSDAY_ALLOWANCE) break;

      const alreadyRequested = passRequests.some(
        (r) => r.prepSessionId === session.id && r.profileId === exhausted.id,
      );
      if (alreadyRequested) continue;

      passRequests.push({
        id: id('pass', passRequests.length + 1),
        prepSessionId: session.id,
        profileId: exhausted.id,
        status: 'consumed',
        consumedAllowance: true,
        grantedBy: null,
        requestedAt: `${session.sessionDate}T08:00:00.000Z`,
      });
    }
  }

  return {
    schoolYears: [schoolYear],
    quarters,
    categories,
    classes,
    profiles,
    profileRoles,
    classAssignments,
    students,
    enrollments,
    classSessions,
    registerEntries,
    visitors,
    visitorAttendance,
    prepSessions,
    prepAttendance,
    passRequests,
    sundayAttendance,
  };
}
