'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronRight, GraduationCap } from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Skeleton,
  Tabs,
} from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { ClassStudentRow } from '@/lib/data/repository';
import type { Quarter, SchoolYear, Uuid } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { TODAY } from '@/lib/domain/clock';
import { END_REASON_LABEL } from '@/lib/domain/labels';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import { RegisterGridCard } from '@/app/(app)/class/history/RegisterGridCard';

interface Loaded {
  quarters: Quarter[];
  students: ClassStudentRow[];
  quarterId: Uuid;
}

/**
 * One class's record for the year it ran: who was in it, and the register for each quarter.
 *
 * Reads the class row for that year, so a past year shows exactly who was enrolled then, including
 * anyone who left part way. `showStudents` is off for a class running now, whose roster already
 * sits above this on the page.
 */
export function ClassYearRecord({
  classId,
  schoolYear,
  showStudents,
}: {
  classId: Uuid;
  schoolYear: SchoolYear;
  showStudents: boolean;
}) {
  const repository = useMemo(() => getRepository(), []);
  const [state, setState] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [quarters, students, current] = await Promise.all([
        repository.listQuarters(schoolYear.id),
        repository.listClassStudents(classId),
        schoolYear.status === 'active'
          ? repository.getCurrentQuarter(schoolYear.id, TODAY)
          : Promise.resolve(null),
      ]);

      // This year opens on the quarter under way; a past year opens on its first.
      const quarterId = current?.id ?? quarters[0]?.id;
      if (quarterId === undefined) throw new Error('That year has no quarters');

      setState({ quarters, students, quarterId });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the class record'));
    }
  }, [repository, classId, schoolYear]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<GraduationCap className="h-5 w-5" />}
          title="Could not load the class record"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) return <Skeleton className="h-64 w-full" />;

  // One row per person, from their latest enrolment: someone who left and came back is one student.
  const people = [
    ...new Map(state.students.map((row) => [row.student.id, row] as const)).values(),
  ];

  return (
    <div className="space-y-3">
      {showStudents ? (
        <Card className="overflow-hidden">
          <CardHeader
            title={`Students in ${schoolYear.label}`}
            subtitle={
              people.length === 0
                ? 'Nobody was enrolled'
                : `${people.length} enrolled at some point. Open one for their full record.`
            }
          />
          {people.length === 0 ? null : (
            <ul className="divide-y divide-slate-100">
              {people.map(({ student, enrollment }) => (
                <li key={student.id}>
                  <Link
                    href={`/admin/students/${student.id}` as `/admin/students/${string}`}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
                  >
                    <Avatar fullName={student.fullName} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">
                        {student.fullName}
                      </span>
                      <span className="block truncate text-xs text-slate-400">
                        {student.studentCode} · {formatDate(enrollment.startedOn)}
                        {enrollment.endedOn === null ? '' : ` — ${formatDate(enrollment.endedOn)}`}
                      </span>
                    </span>
                    {enrollment.endedOn === null ? (
                      <Badge tone="success">Current</Badge>
                    ) : enrollment.endReason === null ? null : (
                      <Badge tone="neutral">{END_REASON_LABEL[enrollment.endReason]}</Badge>
                    )}
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}

      <Card className="px-2">
        <Tabs
          label="Select quarter"
          items={state.quarters.map((quarter) => ({
            value: quarter.id,
            label: quarter.label.replace(' Quarter', ''),
          }))}
          value={state.quarterId}
          onChange={(quarterId) =>
            setState((current) => (current === null ? current : { ...current, quarterId }))
          }
        />
      </Card>

      <RegisterGridCard classId={classId} quarterId={state.quarterId} />
    </div>
  );
}
