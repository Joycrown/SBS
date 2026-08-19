'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarCheck, Ticket, UserCheck } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import type { WorkerPrepStanding } from '@/lib/data/repository';
import type { PrepAttendance, PrepSession } from '@/lib/data/types';

interface LoadedState {
  standing: WorkerPrepStanding;
  prep: Array<{ session: PrepSession; record: PrepAttendance | null }>;
}

export function MyAttendance() {
  const repository = useMemo(() => getRepository(), []);
  const [state, setState] = useState<LoadedState | null>(null);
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

      const [standing, sessions] = await Promise.all([
        repository.getPrepStanding(session.profile.id, year.id),
        repository.listPrepSessions(year.id),
      ]);

      const prep = await Promise.all(
        sessions.map(async (prepSession) => {
          const records = await repository.listPrepAttendance(prepSession.id);
          return {
            session: prepSession,
            record: records.find((record) => record.profileId === session.profile.id) ?? null,
          };
        }),
      );

      setState({ standing, prep });
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Could not load your attendance');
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

  const attended = state.prep.filter((entry) => entry.record?.status !== 'absent').length;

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
          subtitle={`${attended} of ${state.prep.length} sessions attended`}
        />
        <ul className="divide-y divide-slate-100">
          {state.prep.map((entry) => (
            <li
              key={entry.session.id}
              className="flex items-center justify-between gap-3 px-4 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <CalendarCheck aria-hidden className="h-4 w-4 shrink-0 text-slate-300" />
                <div className="min-w-0">
                  <p className="text-sm text-slate-900">{entry.session.sessionDate}</p>
                  <p className="text-xs text-slate-400">{describe(entry)}</p>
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
                {entry.record === null ? 'Not marked' : entry.record.status}
              </Badge>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** Every absence states its cause, so a worker never sees an unexplained mark. */
function describe(entry: { session: PrepSession; record: PrepAttendance | null }): string {
  const { session, record } = entry;
  if (record === null) return 'No record for this session';

  if (record.status === 'absent') {
    if (record.source === 'auto_absent') return 'Automatic absence — no free Thursdays left';
    if (record.minutesPresent > 0) {
      return `Absent — only ${record.minutesPresent} minutes online, 20 required`;
    }
    return 'Marked absent on site';
  }

  if (session.mode === 'combined') return 'Whole class online — no pass used';
  if (record.source === 'self_checkin') return 'Online check-in as an always-remote worker';
  if (record.freeThursdayUsed) return `Online with a free Thursday · ${record.minutesPresent} min`;
  if (record.source === 'webhook') return `Online · ${record.minutesPresent} min`;
  return 'Attended in person';
}
