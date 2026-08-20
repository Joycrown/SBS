'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, GraduationCap, UserRoundPlus } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  CardHeader,
  EmptyState,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { StudentDetail, StudentSessionEntry } from '@/lib/data/repository';
import type { CategoryCode, Uuid } from '@/lib/data/types';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { Button, MarkStudentModal, useToast, type MarkTarget } from '@/components/ui';
import { sessionAccess } from '@/lib/domain/sessionAccess';
import { TODAY } from '@/lib/domain/clock';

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

/** DECISIONS.md: guardian details for children and teenagers, occupation for adults and youths. */
function isMinorCategory(code: CategoryCode | undefined): boolean {
  return code === 'children' || code === 'teenagers';
}

export function StudentProfile({ studentId }: { studentId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const [detail, setDetail] = useState<StudentDetail | null>(null);
  const [sessions, setSessions] = useState<StudentSessionEntry[]>([]);
  const [target, setTarget] = useState<MarkTarget | null>(null);
  const { notify } = useToast();
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [result, history] = await Promise.all([
        repository.getStudentDetail(studentId),
        repository.listStudentSessions(studentId, TODAY),
      ]);
      if (result === null) throw new Error('Student not found');
      setDetail(result);
      setSessions(history);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load the student');
    }
  }, [repository, studentId]);

  useEffect(() => {
    void load();
  }, [load]);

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
            Enrolled from a visitor record first seen {detail.originVisitor.firstSeenOn}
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
              <dd className="min-w-0 truncate text-sm font-medium capitalize text-slate-900">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <CardHeader title="Scores by quarter" subtitle="Attendance and marks this year" />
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
          title="Register history"
          subtitle="Super Admin may correct any Sunday, including closed ones"
        />
        <ul className="divide-y divide-slate-100">
          {sessions.slice(0, 12).map((row) => {
            const access = sessionAccess(row.session.sessionDate, TODAY);
            const marked = row.entry !== null;

            return (
              <li
                key={row.session.id}
                className="flex items-center justify-between gap-3 px-4 py-2.5"
              >
                <div className="min-w-0">
                  <p className="text-sm text-slate-900">{row.session.sessionDate}</p>
                  <p className="text-xs text-slate-400">
                    {row.className} · week {row.session.weekOrdinal}
                    {access === 'closed' ? ' · closed to workforce' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge
                    tone={
                      row.entry === null
                        ? 'neutral'
                        : row.entry.attendance === 'absent'
                          ? 'danger'
                          : row.entry.attendance === 'late'
                            ? 'warning'
                            : 'success'
                    }
                  >
                    {row.entry?.attendance ?? 'Not marked'}
                  </Badge>
                  {access === 'future' ? null : (
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${row.session.sessionDate}`}
                      onClick={() =>
                        setTarget({
                          id: row.session.id,
                          fullName: detail.student.fullName,
                          subtitle: `${row.session.sessionDate} · ${row.className}`,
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
        <ul className="divide-y divide-slate-100">
          {detail.enrollments.map(({ enrollment, className }) => (
            <li key={enrollment.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900">{className}</p>
                <p className="text-xs text-slate-400">
                  {enrollment.startedOn} — {enrollment.endedOn ?? 'present'}
                </p>
              </div>
              <Badge tone={enrollment.endedOn === null ? 'success' : 'neutral'}>
                {enrollment.endedOn === null ? 'Current' : (enrollment.endReason ?? 'Ended')}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
