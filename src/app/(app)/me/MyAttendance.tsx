'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Ticket, UserCheck } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { WorkerDetail } from '@/lib/data/repository';
import { formatDate } from '@/lib/domain/calendar';
import { ATTENDANCE_LABEL } from '@/lib/domain/labels';
import { describePrepRecord } from '@/lib/domain/prep';

export function MyAttendance() {
  const repository = useMemo(() => getRepository(), []);
  const [state, setState] = useState<WorkerDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);

    try {
      const [year, session] = await Promise.all([
        repository.getActiveSchoolYear(),
        repository.getSessionUser(),
      ]);
      if (year === null) throw new Error('No active school year');
      if (session === null) throw new Error('Not signed in');

      const detail = await repository.getWorkerDetail(session.profile.id, year.id);
      if (detail === null) throw new Error('No workforce record found');

      setState(detail);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'your attendance'));
    }
  }, [repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<UserCheck className="h-5 w-5" />}
          title="Could not load your attendance"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  // A session with no record is not one you attended. `record?.status !== 'absent'` counts it as
  // attended, because `undefined !== 'absent'`.
  const attended = state.prep.filter(
    (entry) => entry.record !== null && entry.record.status !== 'absent',
  ).length;
  const sundaysAttended = state.sundays.filter((record) => record.status !== 'absent').length;

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
            <Ticket aria-hidden className="h-4 w-4" />
          </span>
          <p className="label-micro">Free Thursdays</p>
        </div>

        {state.standing.isExempt ? (
          <>
            <p className="mt-2 text-lg font-bold text-slate-900">Always remote</p>
            <p className="mt-0.5 text-xs text-slate-500">
              You are approved to attend prep online every week, so the allowance does not apply.
            </p>
          </>
        ) : (
          <>
            <p className="mt-2 text-xl font-bold text-slate-900">
              {state.standing.remaining}
              <span className="text-sm font-medium text-slate-400">
                {' '}
                of {state.standing.allowance} remaining
              </span>
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {state.standing.used} used this school year.
              {state.standing.remaining === 0
                ? ' Further online attendance is recorded as an absence.'
                : ''}
            </p>
          </>
        )}

        <Link
          href="/me/prep"
          className="mt-3 -ml-2 inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-medium text-primary hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
        >
          Go to prep class
        </Link>
      </Card>

      <Card>
        <CardHeader
          title="Thursday prep class"
          subtitle={
            state.prep.length === 0
              ? 'No Thursdays have been held yet'
              : `${attended} of ${state.prep.length} so far this year`
          }
        />
        {/* Every Thursday to date, including any left unmarked: an absent record and a missing one
            mean different things, and seeing a gap is how a worker spots one to query. */}
        <ul className="divide-y divide-slate-100">
          {state.prep.map((entry) => (
            <li
              key={entry.session.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <CalendarCheck aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-900">{formatDate(entry.session.sessionDate)}</p>
                  <p className="text-xs text-slate-400">
                    {describePrepRecord(entry.session, entry.record)}
                  </p>
                </div>
              </div>
              <Badge
                tone={
                  entry.record === null
                    ? 'neutral'
                    : entry.record.status === 'absent'
                      ? 'danger'
                      : 'success'
                }
              >
                {entry.record === null ? 'Not marked' : ATTENDANCE_LABEL[entry.record.status]}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>

      <Card>
        <CardHeader
          title="Sunday teaching day"
          subtitle={`${sundaysAttended} of ${state.sundays.length} Sundays attended`}
        />
        {state.sundays.length === 0 ? (
          <EmptyState
            title="No Sundays recorded yet"
            description="Your teaching-day attendance appears here once the Super Admin marks it."
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {state.sundays.map((record) => (
              <li key={record.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <CalendarCheck aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
                  <p className="text-sm text-slate-900">{record.sessionDate}</p>
                </div>
                <Badge tone={record.status === 'absent' ? 'danger' : 'success'}>
                  {record.status}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
