'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Hash, ListOrdered, Radio } from 'lucide-react';
import { Badge, Button, Card, EmptyState, Spinner } from '@/components/ui';
import { useSession } from '@/components/layout/SessionProvider';
import { getRepository } from '@/lib/data/provider';
import type { LiveClassCount } from '@/lib/data/repository';
import type { DateOnly, Quarter } from '@/lib/data/types';
import { formatDate } from '@/lib/domain/calendar';
import { liveByCategory, liveTotals, turnoutPercent } from '@/lib/domain/liveAttendance';
import { landingHref } from '@/lib/domain/navigation';
import { sessionAccess } from '@/lib/domain/sessionAccess';
import { firstSundayOf, sundaysToDate, type SundayOption } from '@/lib/domain/sundayActivity';
import { loadFailureMessage } from '@/lib/utils/errorMessage';
import { cn } from '@/lib/utils/cn';
import { useChurchNow } from '@/lib/hooks/useChurchNow';
import { SundayHighlights } from './SundayHighlights';

/*
 * The socket is what moves the number; these are the safety net under it. Often while it is down,
 * and now and then while it is up, because a subscription can join and then never deliver — a
 * table missing from the publication does exactly that, with no error anywhere.
 */
const POLL_WHILE_OFFLINE_MS = 15_000;
const POLL_WHILE_LIVE_MS = 60_000;

/**
 * One number for the whole school — everyone in Sunday school this Sunday — rising as classes mark
 * their registers, without anyone refreshing. Open to everyone signed in.
 *
 * Two views of the same live figures. The count is the number alone, for a screen read from across
 * the room; the summary breaks it down by category, adds the visitors, and names the top classes.
 */
export function LiveAttendanceScreen() {
  const repository = useMemo(() => getRepository(), []);
  const router = useRouter();
  const { session } = useSession();
  const schoolYearId = session?.schoolYearId ?? '';

  const [quarters, setQuarters] = useState<Quarter[] | null>(null);
  // Kept current, so a screen left open overnight moves on to Sunday by itself and knows when the
  // registers close.
  const now = useChurchNow();
  const day = now.date;
  // Kept with the date they were counted for, so a rollover never shows one Sunday's counts under
  // another's heading.
  const [counts, setCounts] = useState<{ date: DateOnly; rows: LiveClassCount[] } | null>(null);
  const [isLive, setLive] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSummary, setSummary] = useState(false);

  const loadQuarters = useCallback(async () => {
    setLoadError(null);
    try {
      if (schoolYearId === '') throw new Error('No active school year');
      setQuarters(await repository.listQuarters(schoolYearId));
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the school year'));
    }
  }, [repository, schoolYearId]);

  useEffect(() => {
    void loadQuarters();
  }, [loadQuarters]);

  // Today when it is Sunday, otherwise the most recent one: midweek, the page shows how last
  // Sunday ended rather than an empty count for one that has not come.
  const sunday = useMemo(
    () => (quarters === null ? null : (sundaysToDate(quarters, day).at(-1) ?? null)),
    [quarters, day],
  );
  const sundayDate = sunday?.date ?? null;

  /*
   * One read at a time. On a busy morning marks arrive faster than a read completes, and every open
   * screen would otherwise fire one per mark. A change arriving mid-read queues exactly one more, so
   * the last mark is always counted and a burst of fifty costs two reads, not fifty.
   */
  const watched = useRef<DateOnly | null>(null);
  const isReading = useRef(false);
  const isQueued = useRef(false);

  const refresh = useCallback(async () => {
    if (isReading.current) {
      isQueued.current = true;
      return;
    }
    isReading.current = true;

    try {
      do {
        isQueued.current = false;
        const date = watched.current;
        if (date === null) return;

        const rows = await repository.getLiveAttendance(date);
        if (watched.current === date) {
          setCounts({ date, rows });
          setUpdatedAt(new Date());
          setLoadError(null);
        }
      } while (isQueued.current);
    } catch (error) {
      setLoadError(loadFailureMessage(error, 'the live count'));
    } finally {
      isReading.current = false;
    }
  }, [repository]);

  useEffect(() => {
    if (sundayDate === null) return;

    watched.current = sundayDate;
    void refresh();

    const stop = repository.watchLiveAttendance(sundayDate, {
      onChange: () => void refresh(),
      onConnectionChange: (live) => {
        setLive(live);
        // Marks saved while the socket was down were never announced, so count again on rejoining.
        if (live) void refresh();
      },
    });

    return () => {
      stop();
      setLive(false);
    };
  }, [repository, refresh, sundayDate]);

  useEffect(() => {
    if (sundayDate === null) return;

    const refreshIfVisible = (): void => {
      if (document.visibilityState === 'visible') void refresh();
    };
    const timer = window.setInterval(
      refreshIfVisible,
      isLive ? POLL_WHILE_LIVE_MS : POLL_WHILE_OFFLINE_MS,
    );
    // A phone locked through the service comes back to a stale number; this brings it up to date.
    document.addEventListener('visibilitychange', refreshIfVisible);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshIfVisible);
    };
  }, [isLive, refresh, sundayDate]);

  function goBack(): void {
    // Opened directly — bookmarked on the laptop by the projector — there is no page behind it, so
    // go where this person would have landed instead.
    if (window.history.length > 1) {
      router.back();
    } else if (session !== null) {
      router.push(
        landingHref({ roles: session.roles, hasClassAssignment: session.hasClassAssignment }),
      );
    }
  }

  const rows = counts !== null && counts.date === sundayDate ? counts.rows : null;

  // Once the registers close at 10:15 the number is the day's count, not a running one. Asked of
  // the real Sunday, not the deployment: open marking on staging must not keep a finished Sunday
  // saying "so far" forever.
  const isMarking = sunday !== null && sessionAccess(sunday.date, now, false) === 'editable';

  let body: React.ReactNode;
  if (rows === null && loadError !== null) {
    body = (
      <Card className="w-full max-w-md">
        <EmptyState
          icon={<Radio className="h-5 w-5" />}
          title="Could not load the live count"
          description={loadError}
          action={
            <Button onClick={() => void (quarters === null ? loadQuarters() : refresh())}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  } else if (quarters !== null && sunday === null) {
    const first = firstSundayOf(quarters);
    body = (
      <Card className="w-full max-w-md">
        <EmptyState
          icon={<Radio className="h-5 w-5" />}
          title="No Sunday to count yet"
          description={
            first === null
              ? 'The school year has no Sundays on its calendar yet.'
              : `The count starts on the first Sunday of the year, ${formatDate(first)}.`
          }
        />
      </Card>
    );
  } else if (rows === null || sunday === null) {
    body = <Spinner label="Counting" />;
  } else {
    body = isSummary ? (
      <Summary
        rows={rows}
        sunday={sunday}
        isMarking={isMarking}
        updatedAt={updatedAt}
      />
    ) : (
      <Count headcount={liveTotals(rows).headcount} isMarking={isMarking} />
    );
  }

  return (
    <div className="flex flex-1 flex-col bg-slate-50">
      <h1 className="sr-only">Live attendance</h1>

      <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-8 sm:py-6">
        <Button variant="outline" onClick={goBack}>
          <ArrowLeft aria-hidden className="h-4 w-4" />
          Back
        </Button>

        <div className="flex min-w-0 flex-col items-center gap-1">
          <LiveBadge isLive={isLive} isFinal={sunday !== null && !isMarking} />
          {sunday === null ? null : (
            <p className="hidden truncate text-xs text-slate-500 sm:block">
              Sunday {formatDate(sunday.date)}
            </p>
          )}
        </div>

        <Button
          variant={isSummary ? 'primary' : 'outline'}
          aria-pressed={isSummary}
          onClick={() => setSummary(!isSummary)}
        >
          {isSummary ? (
            <>
              <Hash aria-hidden className="h-4 w-4" />
              Count
            </>
          ) : (
            <>
              <ListOrdered aria-hidden className="h-4 w-4" />
              Summary
            </>
          )}
        </Button>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center px-4 pb-10 sm:px-8">
        {body}
        {rows !== null && loadError !== null ? (
          <p role="status" className="mt-6 text-center text-xs text-amber-700">
            The latest refresh failed, so this is the last count that came through. It will try
            again.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** The number alone, as large as the screen allows. */
function Count({ headcount, isMarking }: { headcount: number; isMarking: boolean }) {
  return (
    <div className="text-center">
      {/* The live region stays put so screen readers keep following it; only the number inside is
          keyed, so each new count replays the pop that catches the eye from across the room. */}
      <p
        aria-live="polite"
        aria-atomic
        className="text-[7rem] font-bold leading-none tracking-tight tabular-nums text-primary sm:text-[11rem] lg:text-[14rem]"
      >
        <span key={headcount} className="inline-block motion-safe:animate-count-pop">
          {headcount.toLocaleString('en-NG')}
        </span>
      </p>
      <p className="mt-6 text-lg font-medium text-slate-500 sm:text-xl">
        {isMarking ? 'in Sunday school so far' : 'in Sunday school'}
      </p>
    </div>
  );
}

/** The count taken apart: students per category, then visitors, then the total they make. */
function Summary({
  rows,
  sunday,
  isMarking,
  updatedAt,
}: {
  rows: readonly LiveClassCount[];
  sunday: SundayOption;
  isMarking: boolean;
  updatedAt: Date | null;
}) {
  const totals = liveTotals(rows);

  return (
    <div className="w-full max-w-3xl space-y-6">
      <div className="text-center">
        <p className="label-micro">Summary</p>
        <p className="mt-1 text-lg font-bold text-slate-900">
          Sunday {formatDate(sunday.date)} · Week {sunday.weekOrdinal}
        </p>
      </div>

      <Card className="overflow-hidden">
        <dl className="divide-y divide-slate-100">
          {liveByCategory(rows).map((category) => (
            <SummaryRow
              key={category.categoryName}
              label={category.categoryName}
              detail={`of ${category.enrolled} enrolled · ${turnoutPercent(category)}%`}
              value={category.attended}
            />
          ))}
          <SummaryRow label="Visitors" detail="Across all classes" value={totals.visitors} />
          <SummaryRow label="Total" detail="Students and visitors" value={totals.headcount} isTotal />
        </dl>
      </Card>

      <section aria-label="Top classes">
        <h2 className="label-micro mb-3 text-center">Top classes</h2>
        <SundayHighlights rows={rows} />
      </section>

      {/* While registers are open the classes are still marking; after 10:15 the count is settled,
          so it says what was done rather than what is happening. */}
      <p className="text-center text-xs text-slate-400">
        {totals.classesMarking} of {plural(totals.classes, 'class', 'classes')}{' '}
        {isMarking ? 'marking' : 'marked attendance'}
        {updatedAt === null ? '' : ` · Last updated ${formatTime(updatedAt)}`}
      </p>
    </div>
  );
}

function SummaryRow({
  label,
  detail,
  value,
  isTotal = false,
}: {
  label: string;
  detail: string;
  value: number;
  isTotal?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-4 px-6 py-4',
        isTotal && 'bg-primary text-white',
      )}
    >
      <div className="min-w-0">
        <dt className={cn('text-lg font-semibold', isTotal ? 'text-white' : 'text-slate-900')}>
          {label}
        </dt>
        <dd className={cn('text-sm', isTotal ? 'text-white/70' : 'text-slate-500')}>{detail}</dd>
      </div>
      <dd
        className={cn(
          'text-3xl font-bold tabular-nums sm:text-4xl',
          isTotal ? 'text-white' : 'text-slate-900',
        )}
      >
        {value.toLocaleString('en-NG')}
      </dd>
    </div>
  );
}

/**
 * A connected socket says nothing about whether anyone is marking. Once the registers close the
 * number is that Sunday's final count, and a pulsing "Live" over it midweek reads as if Sunday school
 * were still going on.
 */
function LiveBadge({ isLive, isFinal }: { isLive: boolean; isFinal: boolean }) {
  if (isFinal) {
    return (
      <Badge tone="neutral" className="shrink-0">
        Final count
      </Badge>
    );
  }

  return (
    <Badge tone={isLive ? 'success' : 'neutral'} className="shrink-0 gap-1.5">
      <span aria-hidden className="relative flex h-2 w-2">
        {isLive ? (
          <span className="absolute inline-flex h-full w-full rounded-full bg-success opacity-75 motion-safe:animate-ping" />
        ) : null}
        <span
          className={cn(
            'relative inline-flex h-2 w-2 rounded-full',
            isLive ? 'bg-success' : 'bg-slate-400',
          )}
        />
      </span>
      {isLive ? 'Live' : 'Connecting…'}
    </Badge>
  );
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString('en-NG')} ${count === 1 ? one : many}`;
}

/** The church's clock, not the viewer's, matching how the date itself is decided. */
function formatTime(value: Date): string {
  return value.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Africa/Lagos',
  });
}
