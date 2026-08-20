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
import type { StudentDetail } from '@/lib/data/repository';
import type { CategoryCode, Uuid } from '@/lib/data/types';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';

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
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await repository.getStudentDetail(studentId);
      if (result === null) throw new Error('Student not found');
      setDetail(result);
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
