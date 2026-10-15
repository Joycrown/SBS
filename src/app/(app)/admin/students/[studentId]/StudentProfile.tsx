'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Archive,
  ArrowLeft,
  GraduationCap,
  Lock,
  Trash2,
  UserRoundPlus,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Modal,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage, saveFailureMessage } from '@/lib/utils/errorMessage';
import type { StudentDetail, StudentSessionEntry } from '@/lib/data/repository';
import type { CategoryCode, SchoolYear, Uuid } from '@/lib/data/types';
import { MAX_SESSION_SCORE, sessionScore } from '@/lib/domain/scoring';
import { formatDate } from '@/lib/domain/calendar';
import { ATTENDANCE_LABEL, END_REASON_LABEL } from '@/lib/domain/labels';
import { Button, MarkStudentModal, useToast, type MarkTarget } from '@/components/ui';
import { sessionAccess } from '@/lib/domain/sessionAccess';
import { TODAY } from '@/lib/domain/clock';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { cn } from '@/lib/utils/cn';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** A quarter is 13–14 Sundays, so this covers the current one without an unbounded list. */
const VISIBLE_SESSIONS = 14;

/** DECISIONS.md: guardian details for children and teenagers, occupation for adults and youths. */
function isMinorCategory(code: CategoryCode | undefined): boolean {
  return code === 'children' || code === 'teenagers';
}

export function StudentProfile({ studentId }: { studentId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const router = useRouter();
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [sessions, setSessions] = useState<StudentSessionEntry[]>([]);
  const [target, setTarget] = useState<MarkTarget | null>(null);
  const { notify } = useToast();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [recordCount, setRecordCount] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<'archive' | 'delete' | null>(null);
  const [isWorking, setWorking] = useState(false);
  // The year being read. Null until chosen, which means their current year, or their latest.
  const [yearId, setYearId] = useState<Uuid | null>(null);
  const [years, setYears] = useState<SchoolYear[]>([]);
  const [showAllSundays, setShowAllSundays] = useState(false);
  const now = useChurchNow();

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [result, history, records, yearRows] = await Promise.all([
        repository.getStudentDetail(studentId, yearId ?? undefined),
        repository.listStudentSessions(studentId, TODAY),
        repository.countStudentRecords(studentId),
        repository.listSchoolYears(),
      ]);
      if (result === null) throw new Error('Student not found');
      setDetail(result);
      setSessions(history);
      setRecordCount(records);
      setYears(yearRows);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the student'));
    }
  }, [repository, studentId, yearId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleArchive = useCallback(async () => {
    if (detail === null) return;

    setWorking(true);
    try {
      const next = !detail.student.isActive;
      await repository.archiveStudent(studentId, next);
      notify('success', next ? 'Student restored' : 'Student archived. Records are kept.');
      setPendingAction(null);
      await load();
    } catch (error) {
      notify('error', saveFailureMessage(error, 'archive the student'));
    } finally {
      setWorking(false);
    }
  }, [detail, repository, studentId, notify, load]);

  const remove = useCallback(async () => {
    setWorking(true);
    try {
      await repository.deleteStudent(studentId);
      notify('success', 'Student deleted');
      // Nothing left to show, so leave rather than render a profile that no longer exists.
      router.push('/admin/students');
    } catch (error) {
      notify('error', saveFailureMessage(error, 'delete the student'));
      setPendingAction(null);
      setWorking(false);
    }
  }, [repository, studentId, notify, router]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="Could not load the student"
          description={loadError}
          action={
            <Link
              href="/admin/students"
              className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:border-primary hover:text-primary"
            >
              Back to students
            </Link>
          }
        />
      </Card>
    );
  }

  if (detail === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-56 w-full" />
      </div>
    );
  }

  const { student } = detail;
  const minor = isMinorCategory(detail.category?.code);
  // Named once in the header, so each register row only repeats it when the class differs.
  const currentClassName = detail.currentClass?.name ?? null;

  // The years they were enrolled in, newest first, for the picker. `years` is already in that order.
  const enrolledYearIds = new Set(detail.enrollments.map((row) => row.enrollment.schoolYearId));
  const studentYears = years.filter((year) => enrolledYearIds.has(year.id));
  const yearLabelById = new Map(years.map((year) => [year.id, year.label]));
  const shownYear = years.find((year) => year.id === detail.schoolYearId) ?? null;
  const yearLabel = shownYear?.label ?? 'this year';
  const yearClasses = detail.enrollments.filter(
    (row) => row.enrollment.schoolYearId === detail.schoolYearId,
  );
  const yearSessions = sessions.filter((row) => row.schoolYearId === detail.schoolYearId);
  const listedSessions = showAllSundays ? yearSessions : yearSessions.slice(0, VISIBLE_SESSIONS);
  const birthday =
    student.dobDay === null || student.dobMonth === null
      ? '—'
      : `${student.dobDay} ${MONTHS[student.dobMonth - 1] ?? ''}${
          student.dobYear === null ? '' : ` ${student.dobYear}`
        }`;

  const fields: Array<[string, string]> = [
    ['Student code', student.studentCode],
    ['Gender', student.gender],
    ['Date of birth', birthday],
    ['Phone', student.phone ?? '—'],
    ['Email', student.email ?? '—'],
    ['Address', student.address ?? '—'],
  ];

  if (minor) {
    fields.push(['Guardian', student.guardianName ?? '—']);
    fields.push(['Guardian phone', student.guardianPhone ?? '—']);
  } else {
    fields.push(['Occupation', student.occupation ?? '—']);
  }

  return (
    <div className="space-y-3">
      <Link
        href="/admin/students"
        className="-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle"
      >
        <ArrowLeft aria-hidden className="h-4 w-4" />
        All students
      </Link>

      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Avatar fullName={student.fullName} />
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-slate-900">{student.fullName}</p>
              <p className="truncate text-sm text-slate-500">
                {detail.category?.name ?? 'No category'}
                {detail.currentClass === null ? '' : ` · ${detail.currentClass.name}`}
              </p>
            </div>
          </div>
          <Badge tone={student.isActive ? 'success' : 'neutral'}>
            {student.isActive ? 'Active' : 'Inactive'}
          </Badge>
        </div>

        {detail.originVisitor !== null ? (
          <p className="mt-3 flex items-center gap-1.5 rounded-xl bg-primary-subtle px-3 py-2 text-xs text-primary">
            <UserRoundPlus aria-hidden className="h-3.5 w-3.5 shrink-0" />
            Enrolled from a visitor record first seen {formatDate(detail.originVisitor.firstSeenOn)}
          </p>
        ) : null}
      </Card>

      <Card>
        <CardHeader
          title="Details"
          subtitle={minor ? 'Guardian details required for this category' : undefined}
        />
        <dl className="divide-y divide-slate-100">
          {fields.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
              <dt className="text-xs text-slate-500">{label}</dt>
              <dd
                className={cn(
                  // Wraps rather than truncates: an address is useless half-shown.
                  'min-w-0 break-words text-right text-sm font-medium text-slate-900',
                  label === 'Gender' && 'capitalize',
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title={shownYear === null ? 'Record by year' : `Record for ${shownYear.label}`}
          subtitle={
            studentYears.length > 1
              ? 'Choose a year to see their class and marks then'
              : `Their class and marks in ${yearLabel}`
          }
          action={
            studentYears.length > 1 ? (
              <Select
                aria-label="School year"
                className="w-auto"
                value={detail.schoolYearId ?? ''}
                onChange={(event) => {
                  setShowAllSundays(false);
                  setYearId(event.target.value);
                }}
              >
                {studentYears.map((year) => (
                  <option key={year.id} value={year.id}>
                    {year.label}
                  </option>
                ))}
              </Select>
            ) : undefined
          }
        />
        {yearClasses.length === 0 ? (
          <p className="px-5 py-4 text-sm text-slate-500">Not enrolled in a class in {yearLabel}.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {yearClasses.map(({ enrollment, className }) => (
              <li
                key={enrollment.id}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <div className="min-w-0">
                  <Link
                    href={`/admin/classes/${enrollment.classId}` as `/admin/classes/${string}`}
                    className="block truncate text-sm font-medium text-slate-900 hover:text-primary"
                  >
                    {className}
                  </Link>
                  <p className="text-xs text-slate-400">
                    {enrollment.endedOn === null
                      ? `Since ${formatDate(enrollment.startedOn)}`
                      : `${formatDate(enrollment.startedOn)} — ${formatDate(enrollment.endedOn)}`}
                  </p>
                </div>
                <Badge tone={enrollment.endedOn === null ? 'success' : 'neutral'}>
                  {enrollment.endedOn === null
                    ? 'Current'
                    : enrollment.endReason === null
                      ? 'Ended'
                      : END_REASON_LABEL[enrollment.endReason]}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Scores by quarter" subtitle={`Attendance and marks in ${yearLabel}`} />
        <Table caption="Quarter scores">
          <TableHead>
            <TableRow>
              <TableHeaderCell isPinned>Quarter</TableHeaderCell>
              <TableHeaderCell>Recorded</TableHeaderCell>
              <TableHeaderCell>Present</TableHeaderCell>
              <TableHeaderCell>Late</TableHeaderCell>
              <TableHeaderCell>Absent</TableHeaderCell>
              <TableHeaderCell className="text-right">Score</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {detail.quarterTotals.map(({ quarter, totals }) => (
              <TableRow key={quarter.id}>
                <TableCell isPinned className="font-medium">
                  {quarter.label}
                </TableCell>
                <TableCell>{totals.sessionsRecorded}</TableCell>
                <TableCell>{totals.presentCount}</TableCell>
                <TableCell>{totals.lateCount}</TableCell>
                <TableCell>{totals.absentCount}</TableCell>
                <TableCell className="text-right font-semibold">
                  {totals.totalScore}
                  <span className="text-xs font-normal text-slate-400">
                    /{totals.sessionsRecorded * MAX_SESSION_SCORE}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader
          title={`Register history, ${yearLabel}`}
          subtitle={
            listedSessions.length < yearSessions.length
              ? `Most recent ${listedSessions.length} of ${yearSessions.length} Sundays. Any of them may be corrected, including closed ones.`
              : 'Any Sunday may be corrected, including closed ones'
          }
        />
        {yearSessions.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-slate-500">
            No Sundays in {yearLabel} for this student.
          </p>
        ) : null}
        <ul className="divide-y divide-slate-100">
          {listedSessions.map((row) => {
            const access = sessionAccess(row.session.sessionDate, now);
            const marked = row.entry !== null;

            return (
              <li
                key={row.session.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-900">
                    {formatDate(row.session.sessionDate)}
                  </p>
                  <p className="truncate text-xs text-slate-400">
                    Week {row.session.weekOrdinal}
                    {row.className === currentClassName ? '' : ` · ${row.className}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {access === 'closed' ? (
                    <Lock
                      aria-label="Closed to class workforce"
                      className="h-3.5 w-3.5 text-slate-300"
                    />
                  ) : null}
                  {row.entry === null ? (
                    <span className="text-xs text-slate-400">Not marked</span>
                  ) : (
                    <>
                      <Badge
                        tone={
                          row.entry.attendance === 'absent'
                            ? 'danger'
                            : row.entry.attendance === 'late'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {ATTENDANCE_LABEL[row.entry.attendance]}
                      </Badge>
                      <span className="w-11 text-right text-xs tabular-nums text-slate-500">
                        {sessionScore({
                          attendance: row.entry.attendance,
                          participation: row.entry.participationScore,
                          classwork: row.entry.classworkScore,
                        })}
                        <span className="text-slate-300">/{MAX_SESSION_SCORE}</span>
                      </span>
                    </>
                  )}
                  {access === 'future' ? null : (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${row.session.sessionDate}`}
                      onClick={() =>
                        setTarget({
                          id: row.session.id,
                          fullName: detail.student.fullName,
                          subtitle: `${formatDate(row.session.sessionDate)} · ${row.className}`,
                          isVisitor: false,
                          isConvertible: false,
                          row: {
                            studentId: detail.student.id,
                            attendance: row.entry?.attendance ?? null,
                            participation: row.entry?.participationScore ?? null,
                            classwork: row.entry?.classworkScore ?? null,
                            save: 'clean',
                          },
                        })
                      }
                    >
                      {marked ? 'Edit' : 'Mark'}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {listedSessions.length < yearSessions.length ? (
          <div className="border-t border-slate-100 p-3">
            <Button variant="outline" size="sm" fullWidth onClick={() => setShowAllSundays(true)}>
              Show all {yearSessions.length} Sundays
            </Button>
          </div>
        ) : null}
      </Card>

      <MarkStudentModal
        target={target}
        onClose={() => setTarget(null)}
        onSubmit={(sessionId, row) => {
          if (row.attendance === null) return;

          void repository
            .saveRegisterEntry({
              classSessionId: sessionId,
              studentId: detail.student.id,
              attendance: row.attendance,
              participationScore: row.participation ?? 0,
              classworkScore: row.classwork ?? 0,
            })
            .then(() => {
              notify('success', 'Register entry updated');
              setTarget(null);
              return load();
            })
            .catch(() => notify('error', 'Could not save that change'));
        }}
        onConvert={async () => {
          /* Conversion does not apply from a student profile. */
        }}
      />

      <Card>
        <CardHeader title="Enrolment history" subtitle="Across every school year" />
        {detail.enrollments.length === 0 ? (
          <p className="px-4 pb-4 text-sm text-slate-500">Not enrolled in a class yet.</p>
        ) : null}
        <ul className="divide-y divide-slate-100">
          {detail.enrollments.map(({ enrollment, className }) => (
            <li key={enrollment.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{className}</p>
                <p className="text-xs text-slate-400">
                  {yearLabelById.has(enrollment.schoolYearId)
                    ? `${yearLabelById.get(enrollment.schoolYearId)} · `
                    : ''}
                  {enrollment.endedOn === null
                    ? `Since ${formatDate(enrollment.startedOn)}`
                    : enrollment.endedOn === enrollment.startedOn
                      ? formatDate(enrollment.startedOn)
                      : `${formatDate(enrollment.startedOn)} — ${formatDate(enrollment.endedOn)}`}
                </p>
              </div>
              <Badge tone={enrollment.endedOn === null ? 'success' : 'neutral'}>
                {enrollment.endedOn === null
                  ? 'Current'
                  : enrollment.endReason === null
                    ? 'Ended'
                    : END_REASON_LABEL[enrollment.endReason]}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Remove this student"
          subtitle="Archiving keeps their marks; deleting does not"
        />
        <div className="space-y-4 p-4">
          <div>
            <Button
              variant={student.isActive ? 'outline' : 'primary'}
              onClick={() => setPendingAction('archive')}
            >
              <Archive aria-hidden className="h-4 w-4" />
              {student.isActive ? 'Archive student' : 'Restore student'}
            </Button>
            <p className="mt-1.5 text-xs text-slate-500">
              {student.isActive
                ? 'Keeps every register and score, ends their current enrolment, and hides them from rosters and reports.'
                : 'Puts them back on the school-wide list. Enrol them into a class from the class roster.'}
            </p>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <Button
              variant="danger"
              disabled={recordCount === null || recordCount > 0}
              onClick={() => setPendingAction('delete')}
            >
              <Trash2 aria-hidden className="h-4 w-4" />
              Delete permanently
            </Button>
            <p className="mt-1.5 text-xs text-slate-500">
              {recordCount === null
                ? 'Checking their records.'
                : recordCount > 0
                  ? `Unavailable — ${recordCount} recorded ${recordCount === 1 ? 'Sunday' : 'Sundays'}. Those marks decide prizes, so archive them instead.`
                  : 'No Sundays have been recorded for this student, so nothing is lost. For a duplicate or a mistake.'}
            </p>
          </div>
        </div>
      </Card>

      <Modal
        isOpen={pendingAction === 'archive'}
        onClose={() => setPendingAction(null)}
        title={student.isActive ? `Archive ${student.fullName}?` : `Restore ${student.fullName}?`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button size="sm" isLoading={isWorking} onClick={() => void toggleArchive()}>
              {student.isActive ? 'Archive' : 'Restore'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">
          {student.isActive
            ? 'Their registers and scores are kept and still count toward past quarters. They come off their class roster and stop appearing in reports. You can restore them at any time.'
            : 'They return to the school-wide student list. Enrol them into a class from that class roster.'}
        </p>
      </Modal>

      <Modal
        isOpen={pendingAction === 'delete'}
        onClose={() => setPendingAction(null)}
        title={`Delete ${student.fullName}?`}
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setPendingAction(null)}>
              Cancel
            </Button>
            <Button
              variant="dangerSolid"
              size="sm"
              isLoading={isWorking}
              onClick={() => void remove()}
            >
              Delete
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-sm text-slate-600">
          <p>
            {student.fullName} and their student code {student.studentCode} are erased, along with
            their enrolment history. This cannot be undone.
          </p>
          <p className="rounded-xl bg-warning-subtle px-3 py-2 text-xs text-amber-800">
            If this was the most recently added student in their category, the next one enrolled will
            be given {student.studentCode}.
          </p>
        </div>
      </Modal>
    </div>
  );
}
