'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarClock,
  ClipboardList,
  TrendingUp,
  UserRoundPlus,
  Users,
} from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import { TODAY } from '@/lib/domain/clock';
import type { ClassWithContext, QuarterClassSummary, VisitorRecord } from '@/lib/data/repository';
import type { Quarter, Uuid } from '@/lib/data/types';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import {
  formatMinutes,
  minutesRemaining,
  OPEN_MARKING,
  OPEN_MARKING_MESSAGE,
  REGISTER_CLOSES_LABEL,
  sessionAccess,
} from '@/lib/domain/sessionAccess';
import { useChurchNow } from '@/lib/hooks/useChurchNow';

interface LoadedState {
  context: ClassWithContext;
  quarter: Quarter;
  summary: QuarterClassSummary;
  convertible: VisitorRecord[];
}

export function ClassDashboard({ classId }: { classId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const { session } = useSession();
  const quarter = session?.quarter ?? null;
  const [state, setState] = useState<LoadedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useChurchNow();

  const load = useCallback(async () => {
    setLoadError(null);

    try {
      /*
       * The quarter comes from the session rather than being fetched here.
       *
       * This used to read the active year, then that year's current quarter, then finally the three
       * reads below — three serial round trips where only the last needed to be. The shell has
       * already resolved both, so the screen opens straight into the queries that are actually its
       * own, and the whole load is one trip's worth of latency instead of three.
       */
      if (quarter === null) throw new Error('No quarter for today');

      const [context, summary, visitors] = await Promise.all([
        repository.getClass(classId),
        repository.getQuarterClassSummary(classId, quarter.id, TODAY),
        repository.listClassVisitors(classId),
      ]);

      if (context === null) throw new Error('Class not found');

      setState({
        context,
        quarter,
        summary,
        convertible: visitors.filter((record) => record.isConvertible),
      });
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the dashboard'));
    }
  }, [classId, quarter, repository]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<ClipboardList className="h-5 w-5" />}
          title="Could not load the dashboard"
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      </div>
    );
  }

  const { summary } = state;
  const enrolled = state.context.enrolledCount;
  const registerStatus =
    summary.currentSession === null
      ? 'none'
      : summary.currentSessionRecorded === 0
        ? 'not_started'
        : summary.currentSessionRecorded < enrolled
          ? 'in_progress'
          : 'complete';
  const isMarkingOpen =
    summary.currentSession !== null &&
    sessionAccess(summary.currentSession.sessionDate, now) === 'editable';

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="label-micro">{state.quarter.label}</p>
            <p className="text-lg font-bold text-slate-900">{state.context.class.name}</p>
            <p className="mt-0.5 text-xs text-slate-500">
              {state.context.category.name} · {enrolled} students
            </p>
          </div>
          <RegisterStatusBadge status={registerStatus} />
        </div>

        {summary.currentSession === null ? (
          <p className="mt-3 flex items-center gap-1.5 text-sm text-slate-500">
            <CalendarClock aria-hidden className="h-4 w-4" />
            The quarter has not started yet.
          </p>
        ) : (
          <>
            <p className="mt-3 text-sm text-slate-600">
              {registerStatus === 'complete'
                ? `All ${enrolled} students recorded for ${summary.currentSession.sessionDate}.`
                : registerStatus === 'in_progress'
                  ? `${summary.currentSessionRecorded} of ${enrolled} recorded for ${summary.currentSession.sessionDate}.`
                  : `Nothing recorded yet for ${summary.currentSession.sessionDate}.`}
            </p>
            {/* Said up front, so the register is opened in time rather than found locked. */}
            <p className="mt-1 text-xs text-slate-500">
              {OPEN_MARKING
                ? OPEN_MARKING_MESSAGE
                : isMarkingOpen
                  ? `Marking closes at ${REGISTER_CLOSES_LABEL} today — ${formatMinutes(
                      minutesRemaining(summary.currentSession.sessionDate, now),
                    )} left.`
                  : `Registers can only be marked on Sunday, until ${REGISTER_CLOSES_LABEL}.`}
            </p>
            <Link
              href="/class/register"
              className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            >
              {!isMarkingOpen
                ? 'View the register'
                : registerStatus === 'not_started'
                  ? 'Start the register'
                  : 'Open the register'}
              <ArrowRight aria-hidden className="h-4 w-4" />
            </Link>
          </>
        )}
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard
          icon={<Users className="h-4 w-4" />}
          label="Attendance"
          value={`${Math.round(summary.averageAttendanceRate * 100)}%`}
          detail={`${summary.sessionsRecorded} of ${summary.sessionsTotal} Sundays recorded`}
        />
        <StatCard
          icon={<TrendingUp className="h-4 w-4" />}
          label="Average score"
          value={summary.averageScore.toFixed(1)}
          detail={`out of ${MAX_SESSION_SCORE} this quarter`}
        />
      </div>

      {state.convertible.length > 0 ? (
        <Card>
          <CardHeader
            title="Visitors ready to enrol"
            subtitle={`${state.convertible.length} on their third visit or more`}
          />
          <ul className="divide-y divide-slate-100">
            {state.convertible.map((record) => (
              <li
                key={record.visitor.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <UserRoundPlus aria-hidden className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {record.visitor.fullName}
                    </p>
                    <p className="text-xs text-slate-500">
                      {record.attendedCount} Sundays attended
                    </p>
                  </div>
                </div>
                <Link
                  href="/class/register"
                  className="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-semibold text-primary hover:bg-primary-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                >
                  Convert
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}

function RegisterStatusBadge({
  status,
}: {
  status: 'none' | 'not_started' | 'in_progress' | 'complete';
}) {
  if (status === 'none') return <Badge>Not started</Badge>;
  if (status === 'complete') return <Badge tone="success">Complete</Badge>;
  if (status === 'in_progress') return <Badge tone="warning">In progress</Badge>;
  return <Badge tone="danger">Not started</Badge>;
}

function StatCard({
  icon,
  label,
  value,
  detail,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-subtle text-primary">
          {icon}
        </span>
        <p className="label-micro">{label}</p>
      </div>
      <p className="mt-2 text-xl font-bold text-slate-900">{value}</p>
      <p className="mt-0.5 text-xs text-slate-500">{detail}</p>
    </Card>
  );
}
