'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarCheck, CalendarDays } from 'lucide-react';
import { Badge, Button, Card, CardHeader, EmptyState, Skeleton, Tabs } from '@/components/ui';
import { getRepository } from '@/lib/data/provider';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import type { ClassSessionSummary, ClassWithContext } from '@/lib/data/repository';
import type { Quarter, Uuid } from '@/lib/data/types';
import { TODAY } from '@/lib/domain/clock';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { formatNaira } from '@/lib/domain/register';
import { MAX_SESSION_SCORE } from '@/lib/domain/scoring';
import { OPEN_MARKING, REGISTER_CLOSES_LABEL, sessionAccess } from '@/lib/domain/sessionAccess';
import { cn } from '@/lib/utils/cn';
import { RegisterGridCard } from './RegisterGridCard';

interface LoadedState {
  context: ClassWithContext;
  quarters: Quarter[];
  activeQuarterId: Uuid;
  history: ClassSessionSummary[];
}

export function ClassHistoryScreen({ classId }: { classId: Uuid }) {
  const repository = useMemo(() => getRepository(), []);
  const [state, setState] = useState<LoadedState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const now = useChurchNow();

  const load = useCallback(
    async (quarterId?: Uuid) => {
      setLoadError(null);

      try {
        const year = await repository.getActiveSchoolYear();
        if (year === null) throw new Error('No active school year');

        // Cached, so the quarter is known straight away and the class and its history can be asked
        // for together, rather than the history waiting on the class.
        const [quarters, current] = await Promise.all([
          repository.listQuarters(year.id),
          repository.getCurrentQuarter(year.id, TODAY),
        ]);

        const activeQuarterId = quarterId ?? current?.id ?? quarters[0]?.id;
        if (activeQuarterId === undefined) throw new Error('No quarters defined');

        const [context, history] = await Promise.all([
          repository.getClass(classId),
          repository.listClassSessionSummaries(classId, activeQuarterId, TODAY),
        ]);
        if (context === null) throw new Error('Class not found');

        setState({ context, quarters, activeQuarterId, history });
      } catch (error) {
        setLoadError(loadFailureMessage(error, 'the class history'));
      }
    },
    [classId, repository],
  );

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError !== null) {
    return (
      <Card>
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="Could not load the class history"
          description={loadError}
          action={<Button onClick={() => void load()}>Try again</Button>}
        />
      </Card>
    );
  }

  if (state === null) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  // Every listed Sunday is a recorded one, so the totals run over the whole list.
  const offeringTotal = state.history.reduce(
    (sum, row) => sum + (row.session.offeringAmount ?? 0),
    0,
  );
  const averageScore =
    state.history.length === 0
      ? 0
      : state.history.reduce((sum, row) => sum + row.averageScore, 0) / state.history.length;
  const visitorTotal = state.history.reduce((sum, row) => sum + row.visitors, 0);

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="label-micro">{state.context.category.name}</p>
        <p className="text-lg font-bold text-slate-900">{state.context.class.name}</p>

        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Sundays recorded" value={String(state.history.length)} />
          <Stat label="Average score" value={`${averageScore.toFixed(1)}/${MAX_SESSION_SCORE}`} />
          <Stat label="Visitors" value={String(visitorTotal)} />
          <Stat label="Offering" value={formatNaira(offeringTotal)} />
        </div>
      </Card>

      <Card className="px-2">
        <Tabs
          label="Select quarter"
          items={state.quarters.map((quarter) => ({
            value: quarter.id,
            label: quarter.label.replace(' Quarter', ''),
          }))}
          value={state.activeQuarterId}
          onChange={(id) => void load(id)}
        />
      </Card>

      <RegisterGridCard classId={classId} quarterId={state.activeQuarterId} />

      <Card className="overflow-hidden">
        <CardHeader
          title="Sunday by Sunday"
          subtitle="Most recent first · recorded Sundays only"
        />
        {state.history.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title="Nothing recorded this quarter"
            description="Sundays appear here once a register has been taken."
          />
        ) : (
        <ul className="divide-y divide-slate-100">
          {state.history.map((row) => {
            const access = sessionAccess(row.session.sessionDate, now);

            return (
              <li key={row.session.id} className="px-4 py-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <CalendarCheck
                      aria-hidden
                      className={cn(
                        'h-4 w-4 shrink-0',
                        access === 'editable' ? 'text-primary' : 'text-slate-300',
                      )}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900">
                        {row.session.sessionDate}
                      </p>
                      <p className="text-xs text-slate-400">
                        Week {row.session.weekOrdinal}
                        {access !== 'editable'
                          ? ''
                          : OPEN_MARKING
                            ? ' · open for marking'
                            : ` · open until ${REGISTER_CLOSES_LABEL}`}
                      </p>
                    </div>
                  </div>
                  {row.unmarked > 0 ? (
                    <Badge tone="warning">{row.unmarked} unmarked</Badge>
                  ) : null}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 pl-6 text-xs text-slate-500">
                  <span>{row.present} present</span>
                  <span>{row.absent} absent</span>
                  {row.visitors > 0 ? (
                    <span className="text-amber-700">
                      {row.visitors} {row.visitors === 1 ? 'visitor' : 'visitors'}
                    </span>
                  ) : null}
                  <span className="font-semibold text-primary">
                    avg {row.averageScore.toFixed(1)}/{MAX_SESSION_SCORE}
                  </span>
                  {row.session.offeringAmount === null ? null : (
                    <span>offering {formatNaira(row.session.offeringAmount)}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="label-micro">{label}</p>
      <p className="mt-1 truncate text-base font-bold text-slate-900">{value}</p>
    </div>
  );
}
